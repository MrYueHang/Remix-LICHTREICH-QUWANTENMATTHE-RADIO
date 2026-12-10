import type {
  GrooveStyle,
  PulseProfile,
  RadioTrack,
  SignalSourceMode,
  SpurLaneId,
  SpurMixerState,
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
}

export interface RecordedAudioTake {
  blob: Blob;
  mimeType: string;
  ext: string;
  durationSec: number;
}

interface DeckSlot {
  id: 'A' | 'B';
  gainNode: GainNode;
  sourceNode: AudioBufferSourceNode | null;
  buffer: AudioBuffer | null;
  mode: SignalSourceMode;
  trackId: string | null;
  durationSec: number;
  offsetSec: number;
  startedAtCtxTime: number;
  synthTimer: number | null;
  synthNextStepTime: number;
  synthStepIndex: number;
  synthBpm: number;
  synthProfile: PulseProfile;
  synthStyleTags: string[];
  synthSequence: (number | null)[];
  activeToneLabel: string;
  activeToneId: number | null;
  activeStepIndex: number;
  cleanupTimer: number | null;
}

function buildEqualPowerFadeIn(steps = 32): Float32Array {
  const curve = new Float32Array(steps);
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    curve[i] = Math.sin(t * Math.PI * 0.5);
  }
  return curve;
}

function buildEqualPowerFadeOut(steps = 32): Float32Array {
  const curve = new Float32Array(steps);
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    curve[i] = Math.cos(t * Math.PI * 0.5);
  }
  return curve;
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

const DEFAULT_LANE_MIXER: SpurMixerState = {
  core: { muted: false, level: 0.9 },
  grid: { muted: false, level: 0.85 },
  shear: { muted: false, level: 0.8 },
  pulse: { muted: false, level: 0.85 },
};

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

export class RadioAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private shaper: WaveShaperNode | null = null;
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

  private laneGains: Record<SpurLaneId, GainNode> | null = null;

  private decks: [DeckSlot, DeckSlot] | null = null;
  private activeDeckIdx: 0 | 1 = 0;

  private volume = 0.85;
  private intensity: 1 | 2 | 3 | 4 = 3;
  private drive = 0.35;
  private fullSpectrum = true;
  private grooveStyle: GrooveStyle = 'auto';
  private laneMixer: SpurMixerState = {
    core: { ...DEFAULT_LANE_MIXER.core },
    grid: { ...DEFAULT_LANE_MIXER.grid },
    shear: { ...DEFAULT_LANE_MIXER.shear },
    pulse: { ...DEFAULT_LANE_MIXER.pulse },
  };
  private laneActive: Record<SpurLaneId, boolean> = {
    core: false,
    grid: false,
    shear: false,
    pulse: false,
  };

  private playToken = 0;
  private activeAbortController: AbortController | null = null;
  private bufferCache = new Map<string, AudioBuffer>();

  private isPlaying = false;
  private isLoading = false;
  private isCrossfading = false;
  private lastCrossfadeSec = 3.5;
  private crossfadeEndTimer: number | null = null;
  private progressTimer: number | null = null;
  private autoAdvanceTriggeredForToken = -1;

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

      this.shaper = this.ctx.createWaveShaper();
      this.shaper.curve = buildDriveCurve(this.drive);
      this.shaper.oversample = '2x';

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
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 4.5;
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

      this.shaper.connect(this.subShelf);
      this.subShelf.connect(this.midPresence);
      this.midPresence.connect(this.airShelf);
      this.airShelf.connect(this.compressor);
      // Parallel subtle Haas/air space send for wide full-spectrum presence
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

      const createLaneGain = (id: SpurLaneId): GainNode => {
        const g = this.ctx!.createGain();
        const cfg = this.laneMixer[id];
        g.gain.value = cfg.muted ? 0 : cfg.level;
        g.connect(this.shaper!);
        return g;
      };

      this.laneGains = {
        core: createLaneGain('core'),
        grid: createLaneGain('grid'),
        shear: createLaneGain('shear'),
        pulse: createLaneGain('pulse'),
      };

      const createDeck = (id: 'A' | 'B'): DeckSlot => {
        const gainNode = this.ctx!.createGain();
        gainNode.gain.value = 0;
        gainNode.connect(this.compressor!);
        return {
          id,
          gainNode,
          sourceNode: null,
          buffer: null,
          mode: 'idle',
          trackId: null,
          durationSec: 180,
          offsetSec: 0,
          startedAtCtxTime: 0,
          synthTimer: null,
          synthNextStepTime: 0,
          synthStepIndex: 0,
          synthBpm: 124,
          synthProfile: 'techno',
          synthStyleTags: [],
          synthSequence: SEQUENCES_30[0].steps,
          activeToneLabel: '',
          activeToneId: null,
          activeStepIndex: 0,
          cleanupTimer: null,
        };
      };

      this.decks = [createDeck('A'), createDeck('B')];
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    return this.ctx;
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public previewTone(toneId: number): void {
    const ctx = this.ensureContext();
    const destination = this.shaper ?? this.masterGain ?? ctx.destination;
    const spec = playToneById(ctx, toneId, ctx.currentTime, destination, 1.15);
    if (this.decks) {
      const activeDeck = this.decks[this.activeDeckIdx];
      activeDeck.activeToneId = spec.id;
      activeDeck.activeToneLabel = `${spec.code} ${spec.group.toUpperCase()}`;
      this.emitSnapshot();
    }
  }

  public setVolume(nextVolume: number): void {
    this.volume = Math.max(0, Math.min(1, nextVolume));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public setIntensity(nextIntensity: 1 | 2 | 3 | 4): void {
    this.intensity = nextIntensity;
    this.emitSnapshot();
  }

  public setDrive(nextDrive: number): void {
    this.drive = Math.max(0, Math.min(1, nextDrive));
    if (this.shaper) {
      this.shaper.curve = buildDriveCurve(this.drive);
    }
    this.emitSnapshot();
  }

  public setGrooveStyle(nextGroove: GrooveStyle): void {
    this.grooveStyle = nextGroove;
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

  public setLaneConfig(lane: SpurLaneId, patch: Partial<{ muted: boolean; level: number }>): void {
    const current = this.laneMixer[lane];
    const next = {
      muted: patch.muted !== undefined ? patch.muted : current.muted,
      level: patch.level !== undefined ? Math.max(0, Math.min(1, patch.level)) : current.level,
    };
    this.laneMixer = {
      ...this.laneMixer,
      [lane]: next,
    };
    if (this.ctx && this.laneGains) {
      const targetGain = next.muted ? 0 : next.level;
      this.laneGains[lane].gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.02);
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
        // Fallback to native MediaRecorder format if decodeAudioData cannot decode stream container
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
    if (!this.decks) return;
    const clamped = Math.max(60, Math.min(180, bpm || 124));
    this.decks[0].synthBpm = clamped;
    this.decks[1].synthBpm = clamped;
  }

  public updateSequence(sequence: (number | null)[]): void {
    if (!this.decks || sequence.length === 0) return;
    const activeDeck = this.decks[this.activeDeckIdx];
    activeDeck.synthSequence = sequence;
    activeDeck.synthStepIndex = activeDeck.synthStepIndex % sequence.length;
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
    deck.mode = 'idle';
    deck.activeToneId = null;
    deck.activeToneLabel = '';
    this.laneActive = { core: false, grid: false, shear: false, pulse: false };
  }

  private getDeckCurrentTime(deck: DeckSlot): number {
    if (!this.ctx || deck.mode === 'idle') return deck.offsetSec;
    if (!this.isPlaying) return deck.offsetSec;
    const elapsed = Math.max(0, this.ctx.currentTime - deck.startedAtCtxTime);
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
    source.connect(deck.gainNode);

    deck.buffer = buffer;
    deck.sourceNode = source;
    deck.mode = 'audio';
    deck.durationSec = buffer.duration;
    deck.offsetSec = clampedOffset;
    deck.startedAtCtxTime = ctx.currentTime;

    source.start(ctx.currentTime, clampedOffset);
  }

  private startDeckSynthPulse(
    deck: DeckSlot,
    bpm: number,
    profile: PulseProfile,
    durationSec: number,
    offsetSec: number,
    sequence?: (number | null)[],
    styleTags: string[] = []
  ): void {
    const ctx = this.ensureContext();
    if (deck.synthTimer !== null) {
      window.clearInterval(deck.synthTimer);
      deck.synthTimer = null;
    }

    const resolvedSeq =
      sequence && sequence.length > 0 ? sequence : defaultSequenceForProfile(profile);

    deck.buffer = null;
    deck.sourceNode = null;
    deck.mode = 'synth-pulse';
    deck.synthBpm = Math.max(60, Math.min(180, bpm || 124));
    deck.synthProfile = profile;
    deck.synthStyleTags = styleTags;
    deck.synthSequence = resolvedSeq;
    deck.durationSec = Math.max(12, durationSec || 180);
    deck.offsetSec = Math.max(0, Math.min(offsetSec, deck.durationSec - 0.5));
    deck.startedAtCtxTime = ctx.currentTime;

    const sixteenthDur = 60 / deck.synthBpm / 4;
    deck.synthStepIndex = Math.floor(deck.offsetSec / sixteenthDur) % resolvedSeq.length;
    deck.synthNextStepTime = ctx.currentTime + 0.02;

    const scheduleAheadSec = 0.12;
    deck.synthTimer = window.setInterval(() => {
      if (!this.ctx || deck.mode !== 'synth-pulse' || !this.isPlaying) return;
      while (deck.synthNextStepTime < this.ctx.currentTime + scheduleAheadSec) {
        const currentStep = deck.synthStepIndex;
        this.triggerSynthStep(deck, currentStep, deck.synthNextStepTime);
        const stepDur = 60 / deck.synthBpm / 4;
        const seqLen = Math.max(1, deck.synthSequence.length);
        deck.synthStepIndex = (currentStep + 1) % seqLen;
        deck.synthNextStepTime += stepDur;
      }
    }, 25);
  }

  private triggerSynthStep(deck: DeckSlot, step: number, time: number): void {
    if (!this.ctx || !this.laneGains) return;

    const groove = resolveGrooveStyle(
      this.grooveStyle,
      deck.synthProfile,
      deck.synthStyleTags
    );
    const step16 = step % 16;
    const isSwingStep = (groove === 'triphop' || groove === 'hiphop') && step16 % 2 === 1;
    const swingOffset = isSwingStep ? (60 / deck.synthBpm / 4) * 0.16 : 0;
    const t = time + swingOffset;

    const hitCore = { active: false };
    const hitGrid = { active: false };
    const hitShear = { active: false };
    const hitPulse = { active: false };

    // 1. Trigger the 30-Tone Matrix step into its corresponding DJ-Tool lane!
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
        this.laneGains[targetLane]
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

    // 2. Layered 4-Spur DJ-Tool Drum & Modular Backing scaled by Steigerung (intensity 1..4)
    const level = this.intensity;
    if (level >= 2) {
      const coreDest = this.laneGains.core;
      const gridDest = this.laneGains.grid;
      const shearDest = this.laneGains.shear;
      const pulseDest = this.laneGains.pulse;

      if (groove === 'techno' || groove === 'industrial') {
        const isIndustrial = groove === 'industrial';
        // CORE: 4-on-the-floor punch kick + industrial syncopation on escalation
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
            drive: isIndustrial ? 0.65 : this.drive,
          });
          hitCore.active = true;
        }

        // GRID: Offbeat open hats + 16th closed hats + snare/clap on 4 & 12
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

        // SHEAR: Industrial saw/square stabs on escalation
        if (level >= 3 && (isIndustrial ? step16 === 2 || step16 === 10 || step16 === 14 : step16 === 10)) {
          playIndustrialShear(this.ctx, t, shearDest, {
            freq: isIndustrial ? 138.59 : 146.83,
            gain: level >= 4 ? 0.22 : 0.15,
            dur: 0.15,
            pan: step16 === 10 ? 0.3 : -0.3,
          });
          hitShear.active = true;
        }

        // PULSE: Rolling offbeat sub-mid bass on escalation 4
        if (level >= 4 && (step16 === 3 || step16 === 6 || step16 === 11 || step16 === 15)) {
          playToneById(this.ctx, 19, t, pulseDest, 0.72);
          hitPulse.active = true;
        }
      } else if (groove === 'triphop' || groove === 'hiphop') {
        const isHipHop = groove === 'hiphop';
        // CORE: Swung Boom-Bap / Trip-Hop sub kick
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

        // GRID: Heavy snare on 4 & 12 + swung 8th/16th hats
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

        // SHEAR: Dusty industrial texture stab on 14
        if (level >= 3 && (step16 === 7 || step16 === 15)) {
          playIndustrialShear(this.ctx, t, shearDest, {
            freq: 164.81,
            gain: 0.14,
            dur: 0.18,
            pan: 0.25,
          });
          hitShear.active = true;
        }

        // PULSE: Deep analog bass anchor on 0 & 10
        if (level >= 3 && (step16 === 0 || step16 === 10)) {
          playToneById(this.ctx, 20, t, pulseDest, 0.8);
          hitPulse.active = true;
        }
      } else {
        // SKABRUCH: Fast driving offbeat pulse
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

    this.laneActive = {
      core: hitCore.active && !this.laneMixer.core.muted,
      grid: hitGrid.active && !this.laneMixer.grid.muted,
      shear: hitShear.active && !this.laneMixer.shear.muted,
      pulse: hitPulse.active && !this.laneMixer.pulse.muted,
    };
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
        this.bufferCache.set(url, decoded);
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
      this.bufferCache.set(url, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  public async playTrack(
    track: RadioTrack,
    profile: PulseProfile,
    options: { crossfadeSec: number; startAtSec?: number; fallbackSequence?: (number | null)[] }
  ): Promise<void> {
    const ctx = this.ensureContext();
    const myToken = ++this.playToken;
    this.autoAdvanceTriggeredForToken = -1;

    if (this.activeAbortController) {
      this.activeAbortController.abort();
    }
    const abortController = new AbortController();
    this.activeAbortController = abortController;

    this.isLoading = true;
    this.emitSnapshot();

    const buffer = await this.resolveAudioBuffer(track.audioUrl, abortController.signal);
    if (myToken !== this.playToken || !this.decks) {
      return;
    }

    this.isLoading = false;

    if (buffer && Math.abs(buffer.duration - track.durationSec) > 1) {
      this.onDurationResolved?.(track.id, buffer.duration);
    }

    const prevIdx = this.activeDeckIdx;
    const prevDeck = this.decks[prevIdx];
    const shouldCrossfade =
      this.isPlaying &&
      prevDeck.mode !== 'idle' &&
      options.crossfadeSec > 0.05;

    const nextIdx: 0 | 1 = shouldCrossfade ? (prevIdx === 0 ? 1 : 0) : prevIdx;
    const nextDeck = this.decks[nextIdx];

    if (!shouldCrossfade) {
      this.stopDeckImmediate(this.decks[0]);
      this.stopDeckImmediate(this.decks[1]);
    } else {
      if (nextDeck.cleanupTimer !== null) {
        window.clearTimeout(nextDeck.cleanupTimer);
        nextDeck.cleanupTimer = null;
      }
      this.stopDeckImmediate(nextDeck);
    }

    this.activeDeckIdx = nextIdx;
    this.isPlaying = true;
    nextDeck.trackId = track.id;

    const startOffset = options.startAtSec ?? 0;
    const styleTags = track.universalItem?.soundSpec.styleTags ?? [];
    if (buffer) {
      this.startDeckAudioBuffer(nextDeck, buffer, startOffset);
    } else {
      this.startDeckSynthPulse(
        nextDeck,
        track.bpm,
        profile,
        track.durationSec,
        startOffset,
        track.toneSequence ?? options.fallbackSequence,
        styleTags
      );
    }

    const now = ctx.currentTime;
    nextDeck.gainNode.gain.cancelScheduledValues(now);

    if (shouldCrossfade) {
      const fadeDuration = Math.min(8, Math.max(0.1, options.crossfadeSec));
      this.isCrossfading = true;
      if (this.crossfadeEndTimer !== null) {
        window.clearTimeout(this.crossfadeEndTimer);
      }

      nextDeck.gainNode.gain.setValueAtTime(0, now);
      nextDeck.gainNode.gain.setValueCurveAtTime(buildEqualPowerFadeIn(), now, fadeDuration);

      prevDeck.gainNode.gain.cancelScheduledValues(now);
      const currentPrevGain = prevDeck.gainNode.gain.value;
      prevDeck.gainNode.gain.setValueAtTime(currentPrevGain, now);
      prevDeck.gainNode.gain.setValueCurveAtTime(
        buildEqualPowerFadeOut().map((v) => v * Math.max(0.05, currentPrevGain)),
        now,
        fadeDuration
      );

      const capturedPrevDeck = prevDeck;
      capturedPrevDeck.cleanupTimer = window.setTimeout(() => {
        this.stopDeckImmediate(capturedPrevDeck);
      }, fadeDuration * 1000 + 80);

      this.crossfadeEndTimer = window.setTimeout(() => {
        this.isCrossfading = false;
        this.emitSnapshot();
      }, fadeDuration * 1000 + 80);
    } else {
      this.isCrossfading = false;
      nextDeck.gainNode.gain.setValueAtTime(0, now);
      nextDeck.gainNode.gain.linearRampToValueAtTime(1, now + 0.025);
    }

    this.ensureProgressLoop(options.crossfadeSec);
    this.emitSnapshot();
  }

  public updateCrossfadeSetting(crossfadeSec: number): void {
    this.lastCrossfadeSec = crossfadeSec;
  }

  private ensureProgressLoop(crossfadeSec: number): void {
    this.lastCrossfadeSec = crossfadeSec;
    if (this.progressTimer !== null) return;

    this.progressTimer = window.setInterval(() => {
      if (!this.decks || !this.isPlaying) return;
      const activeDeck = this.decks[this.activeDeckIdx];
      if (activeDeck.mode === 'idle') return;

      const current = this.getDeckCurrentTime(activeDeck);
      const dur = activeDeck.durationSec;
      const effectiveFade = Math.min(this.lastCrossfadeSec, Math.max(0, dur * 0.4));
      const advancePoint = Math.max(0.5, dur - (effectiveFade > 0.1 ? effectiveFade : 0.12));

      if (current >= advancePoint && this.autoAdvanceTriggeredForToken !== this.playToken) {
        this.autoAdvanceTriggeredForToken = this.playToken;
        this.onAutoAdvance?.();
      }

      this.emitSnapshot();
    }, 65);
  }

  public pause(): void {
    if (!this.decks || !this.isPlaying) return;
    const activeDeck = this.decks[this.activeDeckIdx];
    const current = this.getDeckCurrentTime(activeDeck);
    activeDeck.offsetSec = current;

    const otherDeck = this.decks[this.activeDeckIdx === 0 ? 1 : 0];
    this.stopDeckImmediate(otherDeck);

    if (activeDeck.synthTimer !== null) {
      window.clearInterval(activeDeck.synthTimer);
      activeDeck.synthTimer = null;
    }
    if (activeDeck.sourceNode) {
      try {
        activeDeck.sourceNode.stop();
        activeDeck.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      activeDeck.sourceNode = null;
    }

    this.isPlaying = false;
    this.isCrossfading = false;
    this.laneActive = { core: false, grid: false, shear: false, pulse: false };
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

    const activeDeck = this.decks[this.activeDeckIdx];
    if (activeDeck.trackId !== track.id || activeDeck.mode === 'idle') {
      await this.playTrack(track, profile, { crossfadeSec, fallbackSequence });
      return;
    }

    const ctx = this.ensureContext();
    this.isPlaying = true;

    if (activeDeck.buffer) {
      this.startDeckAudioBuffer(activeDeck, activeDeck.buffer, activeDeck.offsetSec);
    } else {
      this.startDeckSynthPulse(
        activeDeck,
        track.bpm,
        profile,
        track.durationSec,
        activeDeck.offsetSec,
        track.toneSequence ?? fallbackSequence,
        track.universalItem?.soundSpec.styleTags ?? []
      );
    }

    const now = ctx.currentTime;
    activeDeck.gainNode.gain.cancelScheduledValues(now);
    activeDeck.gainNode.gain.setValueAtTime(0, now);
    activeDeck.gainNode.gain.linearRampToValueAtTime(1, now + 0.03);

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
    const activeDeck = this.decks[this.activeDeckIdx];
    const clamped = Math.max(0, Math.min(targetSec, Math.max(1, activeDeck.durationSec - 0.5)));
    activeDeck.offsetSec = clamped;
    this.autoAdvanceTriggeredForToken = -1;

    if (this.isPlaying) {
      if (activeDeck.buffer) {
        this.startDeckAudioBuffer(activeDeck, activeDeck.buffer, clamped);
      } else {
        this.startDeckSynthPulse(
          activeDeck,
          track.bpm,
          profile,
          track.durationSec,
          clamped,
          track.toneSequence ?? fallbackSequence,
          track.universalItem?.soundSpec.styleTags ?? []
        );
      }
    }
    this.emitSnapshot();
  }

  private emitSnapshot(): void {
    const activeDeck = this.decks?.[this.activeDeckIdx];
    const resolvedGroove = activeDeck
      ? resolveGrooveStyle(this.grooveStyle, activeDeck.synthProfile, activeDeck.synthStyleTags)
      : 'techno';
    const recordingSec = this.isRecording
      ? Math.max(0, Math.floor((Date.now() - this.recordingStartedAt) / 1000))
      : 0;

    if (!this.decks || !activeDeck) {
      this.onSnapshot?.({
        isPlaying: false,
        isLoading: this.isLoading,
        signalMode: 'idle',
        currentTimeSec: 0,
        durationSec: 0,
        isCrossfading: false,
        activeToneId: null,
        activeStepIndex: 0,
        intensity: this.intensity,
        drive: this.drive,
        grooveStyle: this.grooveStyle,
        resolvedGroove,
        laneMixer: this.laneMixer,
        laneActive: this.laneActive,
        isRecording: this.isRecording,
        recordingSec,
        fullSpectrum: this.fullSpectrum,
      });
      return;
    }

    this.onSnapshot?.({
      isPlaying: this.isPlaying,
      isLoading: this.isLoading,
      signalMode: activeDeck.mode,
      currentTimeSec: this.getDeckCurrentTime(activeDeck),
      durationSec: activeDeck.durationSec,
      isCrossfading: this.isCrossfading,
      activeToneLabel: activeDeck.activeToneLabel,
      activeToneId: activeDeck.activeToneId,
      activeStepIndex: activeDeck.activeStepIndex,
      intensity: this.intensity,
      drive: this.drive,
      grooveStyle: this.grooveStyle,
      resolvedGroove,
      laneMixer: this.laneMixer,
      laneActive: this.laneActive,
      isRecording: this.isRecording,
      recordingSec,
      fullSpectrum: this.fullSpectrum,
    });
  }

  public dispose(): void {
    this.disableJamMic();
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
    if (this.activeAbortController) {
      this.activeAbortController.abort();
    }
    if (this.progressTimer !== null) {
      window.clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
    if (this.crossfadeEndTimer !== null) {
      window.clearTimeout(this.crossfadeEndTimer);
      this.crossfadeEndTimer = null;
    }
    if (this.decks) {
      this.stopDeckImmediate(this.decks[0]);
      this.stopDeckImmediate(this.decks[1]);
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
