import type {
  AutoTransitionSnapshot,
  CrossfaderCurve,
  DeckEqState,
  DeckId,
  DeckSnapshot,
  GrooveStyle,
  PulseProfile,
  RadioTrack,
  SignalSourceMode,
  SpurLaneId,
  SpurMixerState,
  TransitionBars,
  TransitionStyle,
} from '../types/radio';
import {
  playHiHat,
  playIndustrialShear,
  playPunchKick,
  playSnareClap,
  playToneById,
} from '../tones30';
import { SEQUENCES_30, triggerSequenceStep } from '../sequencer30';
import { loadMediaBlob } from '../utils/localPersistence';
import {
  DEFAULT_DECK_EQ,
  clamp01,
  computeBeatPhase,
  computeBipolarFilterParams,
  computeCrossfaderGains,
  computeSyncedPhaseOffsetSec,
  eqNormalizedToDb,
  evaluateAutoTransitionFrame,
  transitionDurationSec,
} from '../utils/djTransitions';

export interface EngineSnapshot {
  isPlaying: boolean;
  isLoading: boolean;
  signalMode: SignalSourceMode;
  currentTimeSec: number;
  durationSec: number;
  isCrossfading: boolean;
  activeToneLabel?: string;
  activeToneId?: number | null;
  activeStepIndex?: number;
  intensity: 1 | 2 | 3 | 4;
  drive: number;
  grooveStyle: GrooveStyle;
  resolvedGroove: Exclude<GrooveStyle, 'auto'>;
  laneMixer: SpurMixerState;
  laneActive: Record<SpurLaneId, boolean>;
  isRecording: boolean;
  recordingSec: number;
  fullSpectrum: boolean;
  focusedDeckId: DeckId;
  crossfader: number;
  crossfaderCurve: CrossfaderCurve;
  decks: Record<DeckId, DeckSnapshot>;
  autoTransition: AutoTransitionSnapshot | null;
}

export interface RecordedAudioTake {
  blob: Blob;
  mimeType: string;
  ext: string;
  durationSec: number;
}

interface DeckSlot {
  id: DeckId;
  gainNode: GainNode;
  pflGain: GainNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  filter: BiquadFilterNode;
  shaper: WaveShaperNode;
  laneGains: Record<SpurLaneId, GainNode>;

  sourceNode: AudioBufferSourceNode | null;
  buffer: AudioBuffer | null;
  mode: SignalSourceMode;
  isPlaying: boolean;
  isLoading: boolean;
  trackId: string | null;
  trackTitle: string;
  trackArtist: string;
  cover: string;
  audioUrl: string;
  durationSec: number;
  offsetSec: number;
  startedAtCtxTime: number;
  cuePointSec: number;
  pflEnabled: boolean;
  volume: number;
  eq: DeckEqState;

  synthTimer: number | null;
  synthNextStepTime: number;
  synthStepIndex: number;
  bpm: number;
  nativeBpm: number;
  synthProfile: PulseProfile;
  synthStyleTags: string[];
  synthSequence: (number | null)[];
  melody: (number | null)[] | null;
  melodyRoot: number;
  activeToneLabel: string;
  activeToneId: number | null;
  activeStepIndex: number;

  intensity: 1 | 2 | 3 | 4;
  drive: number;
  grooveStyle: GrooveStyle;
  laneMixer: SpurMixerState;
  laneActive: Record<SpurLaneId, boolean>;
  cleanupTimer: number | null;
  loadToken: number;
  abortController: AbortController | null;
}

function buildDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const k = Math.max(0, amount) * 28;
  const nSamples = 1024;
  const buffer = new ArrayBuffer(nSamples * 4);
  const curve = new Float32Array(buffer);
  if (k <= 0.01) {
    for (let i = 0; i < nSamples; i++) {
      curve[i] = (i * 2) / nSamples - 1;
    }
    return curve;
  }
  for (let i = 0; i < nSamples; i++) {
    const x = (i * 2) / nSamples - 1;
    curve[i] = ((1 + k * 0.25) * x) / (1 + k * 0.25 * Math.abs(x));
  }
  return curve;
}

/**
 * Harmonika-/Klarinetten-Stimme für Folk-Kanäle: zwei leicht verstimmte
 * Sägezähne + Rechteck eine Oktave tiefer, durch einen weichen Tiefpass,
 * mit kurzem Vibrato. Eigene Synthese, keine fremden Aufnahmen.
 */
function playHarmonikaNote(
  ctx: AudioContext,
  freq: number,
  time: number,
  dur: number,
  destination: AudioNode
): void {
  const out = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(Math.min(4200, freq * 6), time);
  filter.Q.value = 0.9;
  out.gain.setValueAtTime(0.0001, time);
  out.gain.exponentialRampToValueAtTime(0.11, time + 0.018);
  out.gain.setValueAtTime(0.1, time + Math.max(0.03, dur * 0.7));
  out.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.06);
  const vib = ctx.createOscillator();
  const vibGain = ctx.createGain();
  vib.frequency.value = 5.6;
  vibGain.gain.value = freq * 0.006;
  vib.connect(vibGain);
  const voices: [OscillatorType, number, number][] = [
    ['sawtooth', 1, -6],
    ['sawtooth', 1, 7],
    ['square', 0.5, 0],
  ];
  for (const [type, mult, cents] of voices) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq * mult, time);
    osc.detune.value = cents;
    vibGain.connect(osc.frequency);
    osc.connect(filter);
    osc.start(time);
    osc.stop(time + dur + 0.1);
  }
  filter.connect(out);
  out.connect(destination);
  vib.start(time);
  vib.stop(time + dur + 0.1);
}

function defaultSequenceForProfile(profile: PulseProfile): (number | null)[] {
  if (profile === 'techno') return SEQUENCES_30[0].steps;
  if (profile === 'schnittkante') return SEQUENCES_30[1].steps;
  if (profile === 'triphop') return SEQUENCES_30[2].steps;
  return SEQUENCES_30[3].steps;
}

function resolveGrooveStyle(
  requested: GrooveStyle,
  profile: PulseProfile,
  styleTags: string[]
): Exclude<GrooveStyle, 'auto'> {
  if (requested !== 'auto') return requested;
  const joined = styleTags.join(' ').toLowerCase();
  if (joined.includes('industrial') || joined.includes('noise') || joined.includes('eindustrial')) {
    return 'industrial';
  }
  if (joined.includes('hip-hop') || joined.includes('hiphop') || joined.includes('boom')) {
    return 'hiphop';
  }
  if (joined.includes('trip-hop') || joined.includes('triphop') || joined.includes('dub')) {
    return 'triphop';
  }
  if (joined.includes('ska') || joined.includes('offbeat')) {
    return 'skabruch';
  }
  if (profile === 'triphop') return 'triphop';
  if (profile === 'skabruch') return 'skabruch';
  if (profile === 'schnittkante') return 'industrial';
  return 'techno';
}

function cloneDefaultLaneMixer(): SpurMixerState {
  return {
    core: { muted: false, level: 0.9 },
    grid: { muted: false, level: 0.85 },
    shear: { muted: false, level: 0.8 },
    pulse: { muted: false, level: 0.85 },
  };
}

function createInitialDeckSnapshot(id: DeckId): DeckSnapshot {
  return {
    id,
    isPlaying: false,
    isLoading: false,
    mode: 'idle',
    trackId: null,
    trackTitle: id === 'A' ? 'Deck A frei' : 'Deck B frei',
    trackArtist: 'HerrQünstla',
    cover: '',
    bpm: id === 'A' ? 128 : 134,
    nativeBpm: id === 'A' ? 128 : 134,
    currentTimeSec: 0,
    durationSec: 180,
    cuePointSec: 0,
    pflEnabled: false,
    volume: 1,
    eq: { ...DEFAULT_DECK_EQ },
    beatPhase: 0,
    barBeat: 1,
    activeToneLabel: '',
    activeToneId: null,
    activeStepIndex: 0,
    toneSequence: SEQUENCES_30[id === 'A' ? 0 : 1].steps,
    grooveStyle: 'auto',
    resolvedGroove: id === 'A' ? 'techno' : 'industrial',
    intensity: 3,
    drive: 0.35,
    laneMixer: cloneDefaultLaneMixer(),
    laneActive: { core: false, grid: false, shear: false, pulse: false },
  };
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

interface InternalAutoTransition {
  fromDeck: DeckId;
  toDeck: DeckId;
  style: TransitionStyle;
  bars: TransitionBars;
  durationSec: number;
  startedAtMs: number;
  timer: number | null;
  waitBeatTimer: number | null;
}

export class RadioAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private subShelf: BiquadFilterNode | null = null;
  private midPresence: BiquadFilterNode | null = null;
  private airShelf: BiquadFilterNode | null = null;
  private spaceDelay: DelayNode | null = null;
  private spaceGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private recordChunks: Blob[] = [];
  private isRecording = false;
  private recordingStartedAt = 0;
  private recordingTimer: number | null = null;

  private decks: Record<DeckId, DeckSlot> | null = null;
  private focusedDeckId: DeckId = 'A';
  private crossfader = 0; // 0 = Deck A, 0.5 = center, 1 = Deck B
  private crossfaderCurve: CrossfaderCurve = 'smooth';

  private volume = 0.85;
  private fullSpectrum = true;

  private playToken = 0;
  private bufferCache = new Map<string, AudioBuffer>();

  private lastCrossfadeSec = 3.5;
  private crossfadeAnimTimer: number | null = null;
  private progressTimer: number | null = null;
  private autoAdvanceTriggeredForKey = '';
  private radioAutoAdvanceEnabled = true;

  private autoTransition: InternalAutoTransition | null = null;

  private onSnapshot?: (snapshot: EngineSnapshot) => void;
  private onAutoAdvance?: () => void;
  private onDurationResolved?: (trackId: string, durationSec: number) => void;

  constructor(callbacks: {
    onSnapshot?: (snapshot: EngineSnapshot) => void;
    onAutoAdvance?: () => void;
    onDurationResolved?: (trackId: string, durationSec: number) => void;
  }) {
    this.onSnapshot = callbacks.onSnapshot;
    this.onAutoAdvance = callbacks.onAutoAdvance;
    this.onDurationResolved = callbacks.onDurationResolved;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.subShelf = this.ctx.createBiquadFilter();
      this.subShelf.type = 'lowshelf';
      this.subShelf.frequency.value = 90;
      this.subShelf.gain.value = this.fullSpectrum ? 4.2 : 0;

      this.midPresence = this.ctx.createBiquadFilter();
      this.midPresence.type = 'peaking';
      this.midPresence.frequency.value = 1150;
      this.midPresence.Q.value = 0.75;
      this.midPresence.gain.value = this.fullSpectrum ? 2.4 : 0;

      this.airShelf = this.ctx.createBiquadFilter();
      this.airShelf.type = 'highshelf';
      this.airShelf.frequency.value = 6200;
      this.airShelf.gain.value = this.fullSpectrum ? 4.5 : 0;

      this.spaceDelay = this.ctx.createDelay(0.1);
      this.spaceDelay.delayTime.value = 0.024;
      this.spaceGain = this.ctx.createGain();
      this.spaceGain.gain.value = this.fullSpectrum ? 0.16 : 0;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -13;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 4.2;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;

      this.duckGain = this.ctx.createGain();
      this.duckGain.gain.value = 1;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.78;
      this.analyser.minDecibels = -90;
      this.analyser.maxDecibels = -12;

      this.subShelf.connect(this.midPresence);
      this.midPresence.connect(this.airShelf);
      this.airShelf.connect(this.compressor);
      this.airShelf.connect(this.spaceDelay);
      this.spaceDelay.connect(this.spaceGain);
      this.spaceGain.connect(this.compressor);

      this.compressor.connect(this.duckGain);
      this.duckGain.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      if (typeof this.ctx.createMediaStreamDestination === 'function') {
        this.recordDest = this.ctx.createMediaStreamDestination();
        this.masterGain.connect(this.recordDest);
      }

      const createDeck = (id: DeckId): DeckSlot => {
        const ctx = this.ctx!;
        const shaper = ctx.createWaveShaper();
        shaper.curve = buildDriveCurve(0.35);
        shaper.oversample = '2x';

        const eqLow = ctx.createBiquadFilter();
        eqLow.type = 'lowshelf';
        eqLow.frequency.value = 220;
        eqLow.gain.value = 0;

        const eqMid = ctx.createBiquadFilter();
        eqMid.type = 'peaking';
        eqMid.frequency.value = 1100;
        eqMid.Q.value = 0.85;
        eqMid.gain.value = 0;

        const eqHigh = ctx.createBiquadFilter();
        eqHigh.type = 'highshelf';
        eqHigh.frequency.value = 4500;
        eqHigh.gain.value = 0;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 20000;
        filter.Q.value = 0.707;

        const gainNode = ctx.createGain();
        gainNode.gain.value = 0;

        const pflGain = ctx.createGain();
        pflGain.gain.value = 0;

        // Signal chain: shaper -> eqLow -> eqMid -> eqHigh -> filter -> [gainNode -> subShelf, pflGain -> analyser]
        shaper.connect(eqLow);
        eqLow.connect(eqMid);
        eqMid.connect(eqHigh);
        eqHigh.connect(filter);
        filter.connect(gainNode);
        filter.connect(pflGain);

        gainNode.connect(this.subShelf!);
        // PFL pre-fader cue feeds analyser + speakers cleanly, bypassing recordDest
        pflGain.connect(this.analyser!);

        const laneMixer = cloneDefaultLaneMixer();
        const mkLane = (laneId: SpurLaneId): GainNode => {
          const g = ctx.createGain();
          g.gain.value = laneMixer[laneId].muted ? 0 : laneMixer[laneId].level;
          g.connect(shaper);
          return g;
        };

        return {
          id,
          gainNode,
          pflGain,
          eqLow,
          eqMid,
          eqHigh,
          filter,
          shaper,
          laneGains: {
            core: mkLane('core'),
            grid: mkLane('grid'),
            shear: mkLane('shear'),
            pulse: mkLane('pulse'),
          },
          sourceNode: null,
          buffer: null,
          mode: 'idle',
          isPlaying: false,
          isLoading: false,
          trackId: null,
          trackTitle: id === 'A' ? 'Deck A frei' : 'Deck B frei',
          trackArtist: 'HerrQünstla',
          cover: '',
          audioUrl: '',
          durationSec: 180,
          offsetSec: 0,
          startedAtCtxTime: 0,
          cuePointSec: 0,
          pflEnabled: false,
          volume: 1,
          eq: { ...DEFAULT_DECK_EQ },
          synthTimer: null,
          synthNextStepTime: 0,
          synthStepIndex: 0,
          bpm: id === 'A' ? 128 : 134,
          nativeBpm: id === 'A' ? 128 : 134,
          synthProfile: id === 'A' ? 'techno' : 'schnittkante',
          synthStyleTags: [],
          synthSequence: SEQUENCES_30[id === 'A' ? 0 : 1].steps,
          melody: null,
          melodyRoot: 220,
          activeToneLabel: '',
          activeToneId: null,
          activeStepIndex: 0,
          intensity: 3,
          drive: 0.35,
          grooveStyle: 'auto',
          laneMixer,
          laneActive: { core: false, grid: false, shear: false, pulse: false },
          cleanupTimer: null,
          loadToken: 0,
          abortController: null,
        };
      };

      this.decks = {
        A: createDeck('A'),
        B: createDeck('B'),
      };
      this.applyCrossfaderToDecks();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    return this.ctx;
  }

  private applyCrossfaderToDecks(timeConstant = 0.015): void {
    if (!this.ctx || !this.decks) return;
    const { gainA, gainB } = computeCrossfaderGains(this.crossfader, this.crossfaderCurve);
    const now = this.ctx.currentTime;

    const targetA = this.decks.A.isPlaying ? this.decks.A.volume * gainA : 0;
    const targetB = this.decks.B.isPlaying ? this.decks.B.volume * gainB : 0;

    this.decks.A.gainNode.gain.setTargetAtTime(targetA, now, timeConstant);
    this.decks.B.gainNode.gain.setTargetAtTime(targetB, now, timeConstant);
  }

  private applyDeckEqNodes(deck: DeckSlot): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    deck.eqLow.gain.setTargetAtTime(eqNormalizedToDb(deck.eq.low), now, 0.015);
    deck.eqMid.gain.setTargetAtTime(eqNormalizedToDb(deck.eq.mid), now, 0.015);
    deck.eqHigh.gain.setTargetAtTime(eqNormalizedToDb(deck.eq.high), now, 0.015);

    const fp = computeBipolarFilterParams(deck.eq.filter);
    deck.filter.type = fp.type;
    deck.filter.frequency.setTargetAtTime(fp.frequency, now, 0.02);
    deck.filter.Q.setTargetAtTime(fp.q, now, 0.02);
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public setFocusedDeck(deckId: DeckId): void {
    this.focusedDeckId = deckId;
    this.emitSnapshot();
  }

  public previewTone(toneId: number): void {
    const ctx = this.ensureContext();
    const deck = this.decks?.[this.focusedDeckId];
    const destination = deck?.shaper ?? this.subShelf ?? this.masterGain ?? ctx.destination;
    const spec = playToneById(ctx, toneId, ctx.currentTime, destination, 1.15);
    if (deck) {
      deck.activeToneId = spec.id;
      deck.activeToneLabel = `${spec.code} ${spec.group.toUpperCase()}`;
      this.emitSnapshot();
    }
  }

  public setVolume(nextVolume: number): void {
    this.volume = Math.max(0, Math.min(1, nextVolume));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public setCrossfader(position: number): void {
    this.crossfader = clamp01(position);
    this.applyCrossfaderToDecks(0.012);
    this.emitSnapshot();
  }

  public setCrossfaderCurve(curve: CrossfaderCurve): void {
    this.crossfaderCurve = curve;
    this.applyCrossfaderToDecks(0.012);
    this.emitSnapshot();
  }

  public setDeckVolume(deckId: DeckId, volume: number): void {
    if (!this.decks) return;
    this.decks[deckId].volume = clamp01(volume);
    this.applyCrossfaderToDecks(0.012);
    this.emitSnapshot();
  }

  public setDeckPfl(deckId: DeckId, enabled: boolean): void {
    const ctx = this.ensureContext();
    if (!this.decks) return;
    const deck = this.decks[deckId];
    deck.pflEnabled = enabled;
    deck.pflGain.gain.setTargetAtTime(enabled ? 0.55 : 0, ctx.currentTime, 0.02);
    this.emitSnapshot();
  }

  public setDeckEq(deckId: DeckId, patch: Partial<DeckEqState>): void {
    this.ensureContext();
    if (!this.decks) return;
    const deck = this.decks[deckId];
    deck.eq = {
      low: patch.low !== undefined ? clamp01(patch.low) : deck.eq.low,
      mid: patch.mid !== undefined ? clamp01(patch.mid) : deck.eq.mid,
      high: patch.high !== undefined ? clamp01(patch.high) : deck.eq.high,
      filter: patch.filter !== undefined ? clamp01(patch.filter) : deck.eq.filter,
    };
    this.applyDeckEqNodes(deck);
    this.emitSnapshot();
  }

  public setDeckBpm(deckId: DeckId, bpm: number): void {
    if (!this.decks) return;
    const deck = this.decks[deckId];
    const clamped = Math.max(60, Math.min(180, bpm || 124));
    deck.bpm = clamped;
    if (deck.sourceNode && deck.nativeBpm > 0) {
      const rate = Math.max(0.65, Math.min(1.5, clamped / deck.nativeBpm));
      deck.sourceNode.playbackRate.setTargetAtTime(rate, this.ctx?.currentTime ?? 0, 0.02);
    }
    this.emitSnapshot();
  }

  public setDeckCuePoint(deckId: DeckId, sec?: number): void {
    if (!this.decks) return;
    const deck = this.decks[deckId];
    const current = sec !== undefined ? sec : this.getDeckCurrentTime(deck);
    deck.cuePointSec = Math.max(0, Math.min(Math.max(0, deck.durationSec - 0.5), current));
    this.emitSnapshot();
  }

  public jumpDeckToCue(deckId: DeckId, shouldPlay = false): void {
    if (!this.decks) return;
    const deck = this.decks[deckId];
    const target = Math.max(0, Math.min(deck.cuePointSec, Math.max(0, deck.durationSec - 0.5)));
    deck.offsetSec = target;
    if (shouldPlay) {
      this.startDeckPlayback(deck, target);
    } else {
      this.pauseDeck(deckId);
      deck.offsetSec = target;
    }
    this.emitSnapshot();
  }

  public syncDeck(slaveDeckId: DeckId): void {
    if (!this.decks) return;
    const masterDeckId: DeckId = slaveDeckId === 'A' ? 'B' : 'A';
    const master = this.decks[masterDeckId];
    const slave = this.decks[slaveDeckId];

    const targetBpm = master.bpm;
    this.setDeckBpm(slaveDeckId, targetBpm);

    if (master.isPlaying && slave.isPlaying) {
      const masterTime = this.getDeckCurrentTime(master);
      const slaveTime = this.getDeckCurrentTime(slave);
      const syncedSec = computeSyncedPhaseOffsetSec(masterTime, master.bpm, slaveTime, targetBpm);
      if (syncedSec < slave.durationSec - 0.5) {
        this.seekDeck(slaveDeckId, syncedSec);
      }
    }
    this.emitSnapshot();
  }

  public setIntensity(nextIntensity: 1 | 2 | 3 | 4, deckId?: DeckId): void {
    const targetId = deckId ?? this.focusedDeckId;
    if (this.decks) {
      this.decks[targetId].intensity = nextIntensity;
    }
    this.emitSnapshot();
  }

  public setDrive(nextDrive: number, deckId?: DeckId): void {
    const clamped = Math.max(0, Math.min(1, nextDrive));
    const targetId = deckId ?? this.focusedDeckId;
    if (this.decks) {
      const deck = this.decks[targetId];
      deck.drive = clamped;
      deck.shaper.curve = buildDriveCurve(clamped);
    }
    this.emitSnapshot();
  }

  public setGrooveStyle(nextGroove: GrooveStyle, deckId?: DeckId): void {
    const targetId = deckId ?? this.focusedDeckId;
    if (this.decks) {
      this.decks[targetId].grooveStyle = nextGroove;
    }
    this.emitSnapshot();
  }

  public setFullSpectrum(enabled: boolean): void {
    this.fullSpectrum = enabled;
    if (this.ctx) {
      const t = this.ctx.currentTime;
      this.subShelf?.gain.setTargetAtTime(enabled ? 4.2 : 0, t, 0.03);
      this.midPresence?.gain.setTargetAtTime(enabled ? 2.4 : 0, t, 0.03);
      this.airShelf?.gain.setTargetAtTime(enabled ? 4.5 : 0, t, 0.03);
      this.spaceGain?.gain.setTargetAtTime(enabled ? 0.16 : 0, t, 0.03);
    }
    this.emitSnapshot();
  }

  public setLaneConfig(
    lane: SpurLaneId,
    patch: Partial<{ muted: boolean; level: number }>,
    deckId?: DeckId
  ): void {
    const targetId = deckId ?? this.focusedDeckId;
    if (!this.decks) return;
    const deck = this.decks[targetId];
    const current = deck.laneMixer[lane];
    const next = {
      muted: patch.muted !== undefined ? patch.muted : current.muted,
      level: patch.level !== undefined ? Math.max(0, Math.min(1, patch.level)) : current.level,
    };
    deck.laneMixer = {
      ...deck.laneMixer,
      [lane]: next,
    };
    if (this.ctx) {
      const targetGain = next.muted ? 0 : next.level;
      deck.laneGains[lane].gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.02);
    }
    this.emitSnapshot();
  }

  public setDucking(ducked: boolean): void {
    if (this.ctx && this.duckGain) {
      const target = ducked ? 0.35 : 1.0;
      this.duckGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
  }

  // Mic is opt-in and routed only to the recorder, never to speakers.
  public async enableJamMic(): Promise<void> {
    const ctx = this.ensureContext();
    if (!this.recordDest || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Mikrofon benötigt HTTPS/localhost und Browserfreigabe.');
    }
    await ctx.resume();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    try {
      if (this.ctx !== ctx || !this.recordDest) {
        throw new Error('Audio-Engine nicht mehr aktiv.');
      }
      this.disableJamMic();
      this.micStream = stream;
      this.micSource = ctx.createMediaStreamSource(stream);
      this.micSource.connect(this.recordDest);
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      this.disableJamMic();
      throw error;
    }
  }

  public disableJamMic(): void {
    this.micSource?.disconnect();
    this.micSource = null;
    this.micStream?.getTracks().forEach((track) => track.stop());
    this.micStream = null;
  }

  public startRecording(): boolean {
    const ctx = this.ensureContext();
    if (this.isRecording) return true;
    if (!this.recordDest || typeof MediaRecorder === 'undefined') {
      return false;
    }

    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
    ];
    const supportedMime = candidates.find(
      (mime) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)
    );

    this.recordChunks = [];
    const recorder = supportedMime
      ? new MediaRecorder(this.recordDest.stream, { mimeType: supportedMime })
      : new MediaRecorder(this.recordDest.stream);

    recorder.ondataavailable = (ev: BlobEvent) => {
      if (ev.data && ev.data.size > 0) {
        this.recordChunks.push(ev.data);
      }
    };

    this.mediaRecorder = recorder;
    this.isRecording = true;
    this.recordingStartedAt = Date.now();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    recorder.start(250);

    if (this.recordingTimer !== null) {
      window.clearInterval(this.recordingTimer);
    }
    this.recordingTimer = window.setInterval(() => {
      this.emitSnapshot();
    }, 250);

    this.emitSnapshot();
    return true;
  }

  public async stopRecording(): Promise<RecordedAudioTake | null> {
    const recorder = this.mediaRecorder;
    if (!recorder || !this.isRecording) return null;

    if (this.recordingTimer !== null) {
      window.clearInterval(this.recordingTimer);
      this.recordingTimer = null;
    }

    const durationSec = Math.max(1, (Date.now() - this.recordingStartedAt) / 1000);

    const rawBlob = await new Promise<Blob>((resolve) => {
      const finalize = () => {
        const mime = recorder.mimeType || 'audio/webm';
        resolve(new Blob(this.recordChunks, { type: mime }));
      };
      if (recorder.state === 'inactive') {
        finalize();
        return;
      }
      recorder.onstop = finalize;
      try {
        recorder.stop();
      } catch {
        finalize();
      }
    });

    this.disableJamMic();
    this.mediaRecorder = null;
    this.isRecording = false;
    this.recordChunks = [];
    this.emitSnapshot();

    if (rawBlob.size === 0) return null;

    if (this.ctx) {
      try {
        const arr = await rawBlob.arrayBuffer();
        const decoded = await this.ctx.decodeAudioData(arr);
        const wavBlob = encodeAudioBufferToWav(decoded);
        return {
          blob: wavBlob,
          mimeType: 'audio/wav',
          ext: 'wav',
          durationSec: decoded.duration || durationSec,
        };
      } catch {
        // Fallback to native MediaRecorder format
      }
    }

    const mime = rawBlob.type || 'audio/webm';
    const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
    return {
      blob: rawBlob,
      mimeType: mime,
      ext,
      durationSec,
    };
  }

  public updateBpm(bpm: number): void {
    this.setDeckBpm(this.focusedDeckId, bpm);
  }

  public updateSequence(sequence: (number | null)[], deckId?: DeckId): void {
    const targetId = deckId ?? this.focusedDeckId;
    if (!this.decks || sequence.length === 0) return;
    const deck = this.decks[targetId];
    deck.synthSequence = sequence;
    deck.synthStepIndex = deck.synthStepIndex % sequence.length;
    this.emitSnapshot();
  }

  private stopDeckImmediate(deck: DeckSlot): void {
    if (deck.cleanupTimer !== null) {
      window.clearTimeout(deck.cleanupTimer);
      deck.cleanupTimer = null;
    }
    if (deck.synthTimer !== null) {
      window.clearInterval(deck.synthTimer);
      deck.synthTimer = null;
    }
    if (deck.sourceNode) {
      try {
        deck.sourceNode.onended = null;
        deck.sourceNode.stop();
        deck.sourceNode.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
      deck.sourceNode = null;
    }
    if (this.ctx) {
      const now = this.ctx.currentTime;
      deck.gainNode.gain.cancelScheduledValues(now);
      deck.gainNode.gain.setValueAtTime(0, now);
    }
    deck.isPlaying = false;
    deck.activeToneId = null;
    deck.activeToneLabel = '';
    deck.laneActive = { core: false, grid: false, shear: false, pulse: false };
  }

  private getDeckCurrentTime(deck: DeckSlot): number {
    if (!this.ctx || deck.mode === 'idle') return deck.offsetSec;
    if (!deck.isPlaying) return deck.offsetSec;
    const rate = deck.mode === 'audio' && deck.nativeBpm > 0 ? deck.bpm / deck.nativeBpm : 1;
    const elapsed = Math.max(0, this.ctx.currentTime - deck.startedAtCtxTime) * rate;
    return Math.min(deck.durationSec, deck.offsetSec + elapsed);
  }

  private startDeckAudioBuffer(deck: DeckSlot, buffer: AudioBuffer, offsetSec: number): void {
    const ctx = this.ensureContext();
    if (deck.sourceNode) {
      try {
        deck.sourceNode.stop();
        deck.sourceNode.disconnect();
      } catch {
        // Ignore
      }
    }

    const clampedOffset = Math.max(0, Math.min(offsetSec, Math.max(0, buffer.duration - 0.05)));
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const rate = deck.nativeBpm > 0 ? Math.max(0.65, Math.min(1.5, deck.bpm / deck.nativeBpm)) : 1;
    source.playbackRate.value = rate;
    source.connect(deck.eqLow);

    deck.buffer = buffer;
    deck.sourceNode = source;
    deck.mode = 'audio';
    deck.isPlaying = true;
    deck.durationSec = buffer.duration;
    deck.offsetSec = clampedOffset;
    deck.startedAtCtxTime = ctx.currentTime;

    source.onended = () => {
      if (deck.sourceNode === source && deck.isPlaying) {
        deck.isPlaying = false;
        deck.offsetSec = 0;
        deck.sourceNode = null;
        this.applyCrossfaderToDecks(0.015);
        this.emitSnapshot();
      }
    };

    source.start(ctx.currentTime, clampedOffset);
  }

  private startDeckSynthPulse(
    deck: DeckSlot,
    offsetSec: number
  ): void {
    const ctx = this.ensureContext();
    if (deck.synthTimer !== null) {
      window.clearInterval(deck.synthTimer);
      deck.synthTimer = null;
    }

    const resolvedSeq =
      deck.synthSequence && deck.synthSequence.length > 0
        ? deck.synthSequence
        : defaultSequenceForProfile(deck.synthProfile);

    deck.buffer = null;
    deck.sourceNode = null;
    deck.mode = 'synth-pulse';
    deck.isPlaying = true;
    deck.synthSequence = resolvedSeq;
    deck.durationSec = Math.max(12, deck.durationSec || 180);
    deck.offsetSec = Math.max(0, Math.min(offsetSec, deck.durationSec - 0.5));
    deck.startedAtCtxTime = ctx.currentTime;

    const sixteenthDur = 60 / deck.bpm / 4;
    deck.synthStepIndex = Math.floor(deck.offsetSec / sixteenthDur) % resolvedSeq.length;
    deck.synthNextStepTime = ctx.currentTime + 0.02;

    const scheduleAheadSec = 0.12;
    deck.synthTimer = window.setInterval(() => {
      if (!this.ctx || deck.mode !== 'synth-pulse' || !deck.isPlaying) return;
      while (deck.synthNextStepTime < this.ctx.currentTime + scheduleAheadSec) {
        const currentStep = deck.synthStepIndex;
        this.triggerSynthStep(deck, currentStep, deck.synthNextStepTime);
        const stepDur = 60 / deck.bpm / 4;
        const seqLen = Math.max(1, deck.synthSequence.length);
        deck.synthStepIndex = (currentStep + 1) % seqLen;
        deck.synthNextStepTime += stepDur;
      }
    }, 25);
  }

  private startDeckPlayback(deck: DeckSlot, offsetSec: number): void {
    if (deck.buffer) {
      this.startDeckAudioBuffer(deck, deck.buffer, offsetSec);
    } else {
      this.startDeckSynthPulse(deck, offsetSec);
    }
    this.applyDeckEqNodes(deck);
    this.applyCrossfaderToDecks(0.02);
    this.ensureProgressLoop(this.lastCrossfadeSec);
  }

  private triggerSynthStep(deck: DeckSlot, step: number, time: number): void {
    if (!this.ctx) return;

    const groove = resolveGrooveStyle(
      deck.grooveStyle,
      deck.synthProfile,
      deck.synthStyleTags
    );
    const step16 = step % 16;
    const isSwingStep = (groove === 'triphop' || groove === 'hiphop') && step16 % 2 === 1;
    const swingOffset = isSwingStep ? (60 / deck.bpm / 4) * 0.16 : 0;
    const t = time + swingOffset;

    const hitCore = { active: false };
    const hitGrid = { active: false };
    const hitShear = { active: false };
    const hitPulse = { active: false };

    const rawToneId = deck.synthSequence[step % deck.synthSequence.length];
    if (rawToneId !== null && rawToneId !== undefined) {
      const targetLane: SpurLaneId =
        rawToneId <= 6
          ? 'core'
          : rawToneId <= 12
          ? 'grid'
          : rawToneId <= 18
          ? 'shear'
          : 'pulse';
      const spec = triggerSequenceStep(
        this.ctx,
        deck.synthSequence,
        step,
        t,
        deck.laneGains[targetLane]
      );
      if (spec) {
        deck.activeToneId = spec.id;
        deck.activeToneLabel = `${spec.code} ${spec.group.toUpperCase()}`;
        if (targetLane === 'core') hitCore.active = true;
        if (targetLane === 'grid') hitGrid.active = true;
        if (targetLane === 'shear') hitShear.active = true;
        if (targetLane === 'pulse') hitPulse.active = true;
      }
    } else {
      deck.activeToneId = null;
      deck.activeToneLabel = 'PAUSE';
    }
    deck.activeStepIndex = step;

    if (deck.melody) {
      const semi = deck.melody[step % deck.melody.length];
      if (semi !== null && semi !== undefined) {
        const swingLen = (60 / deck.bpm / 4) * (step16 % 4 === 3 ? 1.9 : 0.95);
        playHarmonikaNote(this.ctx, deck.melodyRoot * Math.pow(2, semi / 12), t, swingLen, deck.laneGains.shear);
        hitShear.active = true;
      }
    }

    const level = deck.intensity;
    if (level >= 2) {
      const coreDest = deck.laneGains.core;
      const gridDest = deck.laneGains.grid;
      const shearDest = deck.laneGains.shear;
      const pulseDest = deck.laneGains.pulse;

      if (groove === 'techno' || groove === 'industrial') {
        const isIndustrial = groove === 'industrial';
        const isKick =
          step16 === 0 ||
          step16 === 4 ||
          step16 === 8 ||
          step16 === 12 ||
          (isIndustrial && level >= 4 && step16 === 14);
        if (isKick) {
          playPunchKick(this.ctx, t, coreDest, {
            baseFreq: isIndustrial ? 42 : 46,
            punchFreq: isIndustrial ? 175 : 148,
            dur: isIndustrial ? 0.27 : 0.22,
            gain: isIndustrial ? 0.56 : 0.48,
            drive: isIndustrial ? 0.65 : deck.drive,
          });
          hitCore.active = true;
        }

        if (level >= 3 && (step16 === 4 || step16 === 12)) {
          playSnareClap(this.ctx, t, gridDest, {
            industrial: isIndustrial,
            gain: isIndustrial ? 0.34 : 0.25,
          });
          hitGrid.active = true;
        }
        if (step16 % 4 === 2) {
          playHiHat(this.ctx, t, gridDest, {
            open: level >= 3,
            gain: level >= 4 ? 0.22 : 0.16,
            pan: 0.2,
          });
          hitGrid.active = true;
        } else if (level >= 4 && step16 % 2 === 1) {
          playHiHat(this.ctx, t, gridDest, { open: false, gain: 0.1, pan: -0.25 });
          hitGrid.active = true;
        }

        if (level >= 3 && (isIndustrial ? step16 === 2 || step16 === 10 || step16 === 14 : step16 === 10)) {
          playIndustrialShear(this.ctx, t, shearDest, {
            freq: isIndustrial ? 138.59 : 146.83,
            gain: level >= 4 ? 0.22 : 0.15,
            dur: 0.15,
            pan: step16 === 10 ? 0.3 : -0.3,
          });
          hitShear.active = true;
        }

        if (level >= 4 && (step16 === 3 || step16 === 6 || step16 === 11 || step16 === 15)) {
          playToneById(this.ctx, 19, t, pulseDest, 0.72);
          hitPulse.active = true;
        }
      } else if (groove === 'triphop' || groove === 'hiphop') {
        const isHipHop = groove === 'hiphop';
        const isKick =
          step16 === 0 ||
          step16 === 6 ||
          step16 === 10 ||
          (isHipHop && level >= 3 && step16 === 14) ||
          (!isHipHop && level >= 4 && step16 === 3);
        if (isKick) {
          playPunchKick(this.ctx, t, coreDest, {
            baseFreq: 40,
            punchFreq: 132,
            dur: 0.32,
            gain: 0.54,
            drive: 0.25,
          });
          hitCore.active = true;
        }

        if (step16 === 4 || step16 === 12) {
          playSnareClap(this.ctx, t, gridDest, {
            industrial: false,
            gain: level >= 3 ? 0.34 : 0.24,
          });
          hitGrid.active = true;
        }
        if (step16 % 2 === 0 || (level >= 4 && step16 % 2 === 1)) {
          playHiHat(this.ctx, t, gridDest, {
            open: step16 === 8,
            gain: step16 % 2 === 0 ? 0.14 : 0.08,
            pan: -0.18,
          });
          hitGrid.active = true;
        }

        if (level >= 3 && (step16 === 7 || step16 === 15)) {
          playIndustrialShear(this.ctx, t, shearDest, {
            freq: 164.81,
            gain: 0.14,
            dur: 0.18,
            pan: 0.25,
          });
          hitShear.active = true;
        }

        if (level >= 3 && (step16 === 0 || step16 === 10)) {
          playToneById(this.ctx, 20, t, pulseDest, 0.8);
          hitPulse.active = true;
        }
      } else {
        if (step16 === 0 || step16 === 4 || step16 === 8 || step16 === 12) {
          playPunchKick(this.ctx, t, coreDest, {
            baseFreq: 48,
            punchFreq: 160,
            dur: 0.18,
            gain: 0.46,
            drive: 0.35,
          });
          hitCore.active = true;
        }
        if (level >= 3 && (step16 === 4 || step16 === 12)) {
          playSnareClap(this.ctx, t, gridDest, { industrial: true, gain: 0.26 });
          hitGrid.active = true;
        }
        if (step16 % 4 === 2) {
          playIndustrialShear(this.ctx, t, shearDest, {
            freq: 220,
            gain: 0.18,
            dur: 0.09,
          });
          hitShear.active = true;
          playToneById(this.ctx, 23, t, pulseDest, 0.78);
          hitPulse.active = true;
        }
      }
    }

    deck.laneActive = {
      core: hitCore.active && !deck.laneMixer.core.muted,
      grid: hitGrid.active && !deck.laneMixer.grid.muted,
      shear: hitShear.active && !deck.laneMixer.shear.muted,
      pulse: hitPulse.active && !deck.laneMixer.pulse.muted,
    };
  }

  /** Entpackt belegt ein 6-Minuten-Stück über 100 MB, darum nur die letzten drei behalten. */
  private merkeBuffer(url: string, buffer: AudioBuffer): void {
    this.bufferCache.set(url, buffer);
    while (this.bufferCache.size > 3) {
      this.bufferCache.delete(this.bufferCache.keys().next().value as string);
    }
  }

  private async resolveAudioBuffer(
    url: string,
    signal: AbortSignal
  ): Promise<AudioBuffer | null> {
    if (!url || !this.ctx) return null;
    const cached = this.bufferCache.get(url);
    if (cached) return cached;

    try {
      if (url.startsWith('idb://')) {
        const blobKey = url.slice('idb://'.length);
        const blob = await loadMediaBlob(blobKey);
        if (!blob || signal.aborted) return null;
        const arrayBuffer = await blob.arrayBuffer();
        if (signal.aborted) return null;
        const decoded = await this.ctx.decodeAudioData(arrayBuffer);
        this.merkeBuffer(url, decoded);
        return decoded;
      }

      const response = await fetch(url, { signal });
      if (!response.ok) return null;
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('application/json')) {
        return null;
      }
      const arrayBuffer = await response.arrayBuffer();
      if (signal.aborted) return null;
      const decoded = await this.ctx.decodeAudioData(arrayBuffer);
      this.merkeBuffer(url, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  /**
   * Load any RadioTrack onto a specific DJ deck (A or B) without disturbing the other deck!
   */
  public async loadDeckTrack(
    deckId: DeckId,
    track: RadioTrack,
    profile: PulseProfile,
    options: {
      autoplay?: boolean;
      startAtSec?: number;
      fallbackSequence?: (number | null)[];
    } = {}
  ): Promise<void> {
    this.ensureContext();
    if (!this.decks) return;

    const deck = this.decks[deckId];
    const myLoadToken = ++deck.loadToken;
    if (deck.abortController) {
      deck.abortController.abort();
    }
    const abortController = new AbortController();
    deck.abortController = abortController;

    deck.isLoading = true;
    deck.trackId = track.id;
    deck.trackTitle = track.title;
    deck.trackArtist = track.artist;
    deck.cover = track.cover;
    deck.audioUrl = track.audioUrl;
    deck.bpm = Math.max(60, Math.min(180, track.bpm || 124));
    deck.nativeBpm = deck.bpm;
    deck.synthProfile = profile;
    deck.synthStyleTags = track.universalItem?.soundSpec.styleTags ?? track.styleTags ?? [];
    deck.melody = Array.isArray(track.melody) && track.melody.length > 0 ? track.melody : null;
    deck.melodyRoot = typeof track.melodyRoot === 'number' && track.melodyRoot > 40 ? track.melodyRoot : 220;
    deck.synthSequence =
      track.toneSequence && track.toneSequence.length > 0
        ? track.toneSequence
        : options.fallbackSequence && options.fallbackSequence.length > 0
        ? options.fallbackSequence
        : defaultSequenceForProfile(profile);
    deck.durationSec = Math.max(12, track.durationSec || 180);
    deck.cuePointSec = 0;

    this.emitSnapshot();

    const buffer = await this.resolveAudioBuffer(track.audioUrl, abortController.signal);
    if (myLoadToken !== deck.loadToken) return;

    deck.isLoading = false;
    if (buffer && Math.abs(buffer.duration - track.durationSec) > 1) {
      deck.durationSec = buffer.duration;
      this.onDurationResolved?.(track.id, buffer.duration);
    }

    const wasPlaying = deck.isPlaying;
    this.stopDeckImmediate(deck);
    deck.buffer = buffer;
    deck.mode = buffer ? 'audio' : 'synth-pulse';
    deck.offsetSec = options.startAtSec ?? 0;

    if (options.autoplay ?? wasPlaying) {
      this.startDeckPlayback(deck, deck.offsetSec);
    }

    this.emitSnapshot();
  }

  public async toggleDeckPlay(
    deckId: DeckId,
    fallbackTrack?: RadioTrack,
    fallbackProfile: PulseProfile = 'techno',
    fallbackSequence?: (number | null)[]
  ): Promise<void> {
    this.ensureContext();
    if (!this.decks) return;
    const deck = this.decks[deckId];

    if (deck.isPlaying) {
      this.pauseDeck(deckId);
      return;
    }

    if (deck.mode === 'idle' && fallbackTrack) {
      await this.loadDeckTrack(deckId, fallbackTrack, fallbackProfile, {
        autoplay: true,
        fallbackSequence,
      });
      return;
    }

    this.startDeckPlayback(deck, deck.offsetSec);
    this.emitSnapshot();
  }

  public pauseDeck(deckId: DeckId): void {
    if (!this.decks) return;
    const deck = this.decks[deckId];
    if (!deck.isPlaying) return;

    deck.offsetSec = this.getDeckCurrentTime(deck);
    if (deck.synthTimer !== null) {
      window.clearInterval(deck.synthTimer);
      deck.synthTimer = null;
    }
    if (deck.sourceNode) {
      try {
        deck.sourceNode.stop();
        deck.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      deck.sourceNode = null;
    }
    deck.isPlaying = false;
    deck.laneActive = { core: false, grid: false, shear: false, pulse: false };
    this.applyCrossfaderToDecks(0.015);
    this.emitSnapshot();
  }

  public seekDeck(deckId: DeckId, targetSec: number): void {
    if (!this.decks) return;
    const deck = this.decks[deckId];
    const clamped = Math.max(0, Math.min(targetSec, Math.max(1, deck.durationSec - 0.5)));
    deck.offsetSec = clamped;
    this.autoAdvanceTriggeredForKey = '';

    if (deck.isPlaying) {
      this.startDeckPlayback(deck, clamped);
    }
    this.emitSnapshot();
  }

  /**
   * DJ.Studio-inspired musical beat-synced auto-transition between Deck A and Deck B.
   */
  public startAutoTransition(
    fromDeckId: DeckId,
    style: TransitionStyle,
    bars: TransitionBars
  ): void {
    this.ensureContext();
    if (!this.decks) return;
    this.cancelAutoTransition();

    const toDeckId: DeckId = fromDeckId === 'A' ? 'B' : 'A';
    const fromDeck = this.decks[fromDeckId];
    const toDeck = this.decks[toDeckId];

    // Match target deck BPM to source deck for locked beat transitions
    const refBpm = fromDeck.bpm || 126;
    this.setDeckBpm(toDeckId, refBpm);

    // Wait for next musical beat on source deck (if playing) so transition drops cleanly in time
    const currentPhase = fromDeck.isPlaying
      ? computeBeatPhase(this.getDeckCurrentTime(fromDeck), refBpm).beatPhase
      : 0;
    const beatDurMs = (60 / refBpm) * 1000;
    const waitMs = fromDeck.isPlaying
      ? Math.max(0, Math.round((1 - currentPhase) * beatDurMs))
      : 0;

    const durationSec = transitionDurationSec(bars, refBpm);

    const internal: InternalAutoTransition = {
      fromDeck: fromDeckId,
      toDeck: toDeckId,
      style,
      bars,
      durationSec,
      startedAtMs: Date.now() + waitMs,
      timer: null,
      waitBeatTimer: null,
    };
    this.autoTransition = internal;
    this.emitSnapshot();

    const begin = () => {
      if (this.autoTransition !== internal || !this.decks) return;
      internal.startedAtMs = Date.now();

      if (!toDeck.isPlaying) {
        const startOffset = Math.max(0, toDeck.cuePointSec);
        this.startDeckPlayback(toDeck, startOffset);
      }

      if (style === 'bass-swap' || style === 'filter-drop') {
        const initial = evaluateAutoTransitionFrame(fromDeckId, toDeckId, style, 0);
        this.setDeckEq(fromDeckId, initial.fromEq);
        this.setDeckEq(toDeckId, initial.toEq);
      }

      internal.timer = window.setInterval(() => {
        if (this.autoTransition !== internal || !this.decks) return;
        const elapsedSec = (Date.now() - internal.startedAtMs) / 1000;
        const progress = Math.min(1, elapsedSec / internal.durationSec);
        const frame = evaluateAutoTransitionFrame(fromDeckId, toDeckId, style, progress);

        this.crossfader = frame.crossfader;
        this.applyCrossfaderToDecks(0.025);

        if (Object.keys(frame.fromEq).length > 0) {
          this.decks[fromDeckId].eq = { ...this.decks[fromDeckId].eq, ...frame.fromEq };
          this.applyDeckEqNodes(this.decks[fromDeckId]);
        }
        if (Object.keys(frame.toEq).length > 0) {
          this.decks[toDeckId].eq = { ...this.decks[toDeckId].eq, ...frame.toEq };
          this.applyDeckEqNodes(this.decks[toDeckId]);
        }

        if (progress >= 1) {
          this.focusedDeckId = toDeckId;
          // Restore neutral EQ on outgoing deck after transition ends so it stays ready for next cue
          this.decks[fromDeckId].eq = { ...DEFAULT_DECK_EQ };
          this.applyDeckEqNodes(this.decks[fromDeckId]);
          this.pauseDeck(fromDeckId);
          this.cancelAutoTransition();
          return;
        }

        this.emitSnapshot();
      }, 35);
    };

    if (waitMs > 12) {
      internal.waitBeatTimer = window.setTimeout(begin, waitMs);
    } else {
      begin();
    }
  }

  public cancelAutoTransition(): void {
    if (!this.autoTransition) return;
    if (this.autoTransition.waitBeatTimer !== null) {
      window.clearTimeout(this.autoTransition.waitBeatTimer);
    }
    if (this.autoTransition.timer !== null) {
      window.clearInterval(this.autoTransition.timer);
    }
    this.autoTransition = null;
    this.emitSnapshot();
  }

  /**
   * Radio / Listen mode seamless playback with automatic crossfader sweep across Deck A & B.
   */
  public async playTrack(
    track: RadioTrack,
    profile: PulseProfile,
    options: { crossfadeSec: number; startAtSec?: number; fallbackSequence?: (number | null)[] }
  ): Promise<void> {
    this.ensureContext();
    if (!this.decks) return;

    this.cancelAutoTransition();
    if (this.crossfadeAnimTimer !== null) {
      window.clearInterval(this.crossfadeAnimTimer);
      this.crossfadeAnimTimer = null;
    }

    const myToken = ++this.playToken;
    this.autoAdvanceTriggeredForKey = '';

    const prevDeckId = this.focusedDeckId;
    const prevDeck = this.decks[prevDeckId];
    const shouldCrossfade =
      prevDeck.isPlaying &&
      prevDeck.mode !== 'idle' &&
      options.crossfadeSec > 0.05;

    const nextDeckId: DeckId = shouldCrossfade ? (prevDeckId === 'A' ? 'B' : 'A') : prevDeckId;
    this.focusedDeckId = nextDeckId;

    await this.loadDeckTrack(nextDeckId, track, profile, {
      autoplay: false,
      startAtSec: options.startAtSec ?? 0,
      fallbackSequence: options.fallbackSequence,
    });

    if (myToken !== this.playToken || !this.decks) return;
    const nextDeck = this.decks[nextDeckId];

    // Ensure clean neutral EQ in radio listen mode
    nextDeck.eq = { ...DEFAULT_DECK_EQ };
    this.applyDeckEqNodes(nextDeck);

    if (!shouldCrossfade) {
      const otherDeck = this.decks[nextDeckId === 'A' ? 'B' : 'A'];
      this.stopDeckImmediate(otherDeck);
      this.crossfader = nextDeckId === 'A' ? 0 : 1;
      this.startDeckPlayback(nextDeck, options.startAtSec ?? 0);
      this.ensureProgressLoop(options.crossfadeSec);
      this.emitSnapshot();
      return;
    }

    // Equal-power radio crossfade from prevDeckId -> nextDeckId
    const fadeSec = Math.min(8, Math.max(0.1, options.crossfadeSec));
    const startCf = prevDeckId === 'A' ? 0 : 1;
    const endCf = nextDeckId === 'A' ? 0 : 1;
    this.crossfader = startCf;
    this.startDeckPlayback(nextDeck, options.startAtSec ?? 0);

    const fadeStartMs = Date.now();
    this.crossfadeAnimTimer = window.setInterval(() => {
      if (myToken !== this.playToken || !this.decks) {
        if (this.crossfadeAnimTimer !== null) {
          window.clearInterval(this.crossfadeAnimTimer);
          this.crossfadeAnimTimer = null;
        }
        return;
      }
      const p = Math.min(1, (Date.now() - fadeStartMs) / (fadeSec * 1000));
      this.crossfader = startCf + (endCf - startCf) * p;
      this.applyCrossfaderToDecks(0.02);

      if (p >= 1) {
        if (this.crossfadeAnimTimer !== null) {
          window.clearInterval(this.crossfadeAnimTimer);
          this.crossfadeAnimTimer = null;
        }
        this.stopDeckImmediate(prevDeck);
        this.emitSnapshot();
      }
    }, 35);

    this.ensureProgressLoop(options.crossfadeSec);
    this.emitSnapshot();
  }

  public updateCrossfadeSetting(crossfadeSec: number): void {
    this.lastCrossfadeSec = crossfadeSec;
  }

  public setRadioAutoAdvanceEnabled(enabled: boolean): void {
    this.radioAutoAdvanceEnabled = enabled;
  }

  private ensureProgressLoop(crossfadeSec: number): void {
    this.lastCrossfadeSec = crossfadeSec;
    if (this.progressTimer !== null) return;

    this.progressTimer = window.setInterval(() => {
      if (!this.decks) return;
      const anyPlaying = this.decks.A.isPlaying || this.decks.B.isPlaying;
      if (!anyPlaying) return;

      const focused = this.decks[this.focusedDeckId];
      if (
        this.radioAutoAdvanceEnabled &&
        focused.isPlaying &&
        focused.mode !== 'idle' &&
        !this.autoTransition
      ) {
        const current = this.getDeckCurrentTime(focused);
        const dur = focused.durationSec;
        const effectiveFade = Math.min(this.lastCrossfadeSec, Math.max(0, dur * 0.4));
        const advancePoint = Math.max(0.5, dur - (effectiveFade > 0.1 ? effectiveFade : 0.12));
        const advanceKey = `${this.playToken}:${focused.id}:${focused.trackId}`;

        if (current >= advancePoint && this.autoAdvanceTriggeredForKey !== advanceKey) {
          this.autoAdvanceTriggeredForKey = advanceKey;
          this.onAutoAdvance?.();
        }
      }

      this.emitSnapshot();
    }, 65);
  }

  public pause(): void {
    this.cancelAutoTransition();
    if (this.crossfadeAnimTimer !== null) {
      window.clearInterval(this.crossfadeAnimTimer);
      this.crossfadeAnimTimer = null;
    }
    if (!this.decks) return;
    this.pauseDeck('A');
    this.pauseDeck('B');
    this.emitSnapshot();
  }

  public async resume(
    track: RadioTrack,
    profile: PulseProfile,
    crossfadeSec: number,
    fallbackSequence?: (number | null)[]
  ): Promise<void> {
    if (!this.decks) {
      await this.playTrack(track, profile, { crossfadeSec, fallbackSequence });
      return;
    }

    const focused = this.decks[this.focusedDeckId];
    if (focused.trackId !== track.id || focused.mode === 'idle') {
      await this.playTrack(track, profile, { crossfadeSec, fallbackSequence });
      return;
    }

    this.ensureContext();
    this.crossfader = this.focusedDeckId === 'A' ? 0 : 1;
    this.startDeckPlayback(focused, focused.offsetSec);
    this.ensureProgressLoop(crossfadeSec);
    this.emitSnapshot();
  }

  public seek(
    targetSec: number,
    track: RadioTrack,
    profile: PulseProfile,
    fallbackSequence?: (number | null)[]
  ): void {
    if (!this.decks) return;
    const focused = this.decks[this.focusedDeckId];
    if (focused.trackId !== track.id) {
      void this.playTrack(track, profile, {
        crossfadeSec: 0,
        startAtSec: targetSec,
        fallbackSequence,
      });
      return;
    }
    this.seekDeck(this.focusedDeckId, targetSec);
  }

  private buildDeckSnapshot(id: DeckId): DeckSnapshot {
    const deck = this.decks?.[id];
    if (!deck) return createInitialDeckSnapshot(id);
    const currentTimeSec = this.getDeckCurrentTime(deck);
    const { beatPhase, barBeat } = computeBeatPhase(currentTimeSec, deck.bpm);
    const resolvedGroove = resolveGrooveStyle(
      deck.grooveStyle,
      deck.synthProfile,
      deck.synthStyleTags
    );

    return {
      id: deck.id,
      isPlaying: deck.isPlaying,
      isLoading: deck.isLoading,
      mode: deck.mode,
      trackId: deck.trackId,
      trackTitle: deck.trackTitle,
      trackArtist: deck.trackArtist,
      cover: deck.cover,
      bpm: deck.bpm,
      nativeBpm: deck.nativeBpm,
      currentTimeSec,
      durationSec: deck.durationSec,
      cuePointSec: deck.cuePointSec,
      pflEnabled: deck.pflEnabled,
      volume: deck.volume,
      eq: { ...deck.eq },
      beatPhase,
      barBeat,
      activeToneLabel: deck.activeToneLabel,
      activeToneId: deck.activeToneId,
      activeStepIndex: deck.activeStepIndex,
      toneSequence: deck.synthSequence,
      grooveStyle: deck.grooveStyle,
      resolvedGroove,
      intensity: deck.intensity,
      drive: deck.drive,
      laneMixer: deck.laneMixer,
      laneActive: deck.laneActive,
    };
  }

  private emitSnapshot(): void {
    const deckA = this.buildDeckSnapshot('A');
    const deckB = this.buildDeckSnapshot('B');
    const focused = this.focusedDeckId === 'A' ? deckA : deckB;

    const recordingSec = this.isRecording
      ? Math.max(0, Math.floor((Date.now() - this.recordingStartedAt) / 1000))
      : 0;

    let autoTransitionSnap: AutoTransitionSnapshot | null = null;
    if (this.autoTransition) {
      const elapsedSec = Math.max(0, (Date.now() - this.autoTransition.startedAtMs) / 1000);
      const progress = Math.max(0, Math.min(1, elapsedSec / this.autoTransition.durationSec));
      const totalBeats = this.autoTransition.bars * 4;
      autoTransitionSnap = {
        active: true,
        fromDeck: this.autoTransition.fromDeck,
        toDeck: this.autoTransition.toDeck,
        style: this.autoTransition.style,
        bars: this.autoTransition.bars,
        progress,
        remainingBeats: Math.max(0, Math.ceil((1 - progress) * totalBeats)),
      };
    }

    const anyPlaying = deckA.isPlaying || deckB.isPlaying;
    const isCrossfading =
      this.crossfadeAnimTimer !== null ||
      Boolean(autoTransitionSnap?.active) ||
      (deckA.isPlaying && deckB.isPlaying);

    this.onSnapshot?.({
      isPlaying: anyPlaying,
      isLoading: deckA.isLoading || deckB.isLoading,
      signalMode: focused.mode,
      currentTimeSec: focused.currentTimeSec,
      durationSec: focused.durationSec,
      isCrossfading,
      activeToneLabel: focused.activeToneLabel,
      activeToneId: focused.activeToneId,
      activeStepIndex: focused.activeStepIndex,
      intensity: focused.intensity,
      drive: focused.drive,
      grooveStyle: focused.grooveStyle,
      resolvedGroove: focused.resolvedGroove,
      laneMixer: focused.laneMixer,
      laneActive: focused.laneActive,
      isRecording: this.isRecording,
      recordingSec,
      fullSpectrum: this.fullSpectrum,
      focusedDeckId: this.focusedDeckId,
      crossfader: this.crossfader,
      crossfaderCurve: this.crossfaderCurve,
      decks: { A: deckA, B: deckB },
      autoTransition: autoTransitionSnap,
    });
  }

  public dispose(): void {
    this.disableJamMic();
    this.cancelAutoTransition();
    if (this.crossfadeAnimTimer !== null) {
      window.clearInterval(this.crossfadeAnimTimer);
      this.crossfadeAnimTimer = null;
    }
    if (this.recordingTimer !== null) {
      window.clearInterval(this.recordingTimer);
      this.recordingTimer = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // Ignore
      }
    }
    if (this.progressTimer !== null) {
      window.clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
    if (this.decks) {
      this.decks.A.abortController?.abort();
      this.decks.B.abortController?.abort();
      this.stopDeckImmediate(this.decks.A);
      this.stopDeckImmediate(this.decks.B);
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export { createInitialDeckSnapshot };
