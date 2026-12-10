import type { PulseProfile, RadioTrack, SignalSourceMode } from '../types/radio';
import { playToneById } from '../tones30';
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

function defaultSequenceForProfile(profile: PulseProfile): (number | null)[] {
  if (profile === 'techno') return SEQUENCES_30[0].steps;
  if (profile === 'schnittkante') return SEQUENCES_30[1].steps;
  if (profile === 'triphop') return SEQUENCES_30[2].steps;
  return SEQUENCES_30[3].steps;
}

export class RadioAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  private decks: [DeckSlot, DeckSlot] | null = null;
  private activeDeckIdx: 0 | 1 = 0;

  private volume = 0.85;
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

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      this.duckGain = this.ctx.createGain();
      this.duckGain.gain.value = 1;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.72;

      this.duckGain.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      const createDeck = (id: 'A' | 'B'): DeckSlot => {
        const gainNode = this.ctx!.createGain();
        gainNode.gain.value = 0;
        gainNode.connect(this.duckGain!);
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
    const destination = this.masterGain ?? ctx.destination;
    const spec = playToneById(ctx, toneId, ctx.currentTime, destination);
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

  public setDucking(ducked: boolean): void {
    if (this.ctx && this.duckGain) {
      const target = ducked ? 0.35 : 1.0;
      this.duckGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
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
    sequence?: (number | null)[]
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
    if (!this.ctx) return;
    const spec = triggerSequenceStep(
      this.ctx,
      deck.synthSequence,
      step,
      time,
      deck.gainNode
    );
    deck.activeStepIndex = step;
    if (spec) {
      deck.activeToneId = spec.id;
      deck.activeToneLabel = `${spec.code} ${spec.group.toUpperCase()}`;
    } else {
      deck.activeToneId = null;
      deck.activeToneLabel = 'PAUSE';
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
    if (buffer) {
      this.startDeckAudioBuffer(nextDeck, buffer, startOffset);
    } else {
      this.startDeckSynthPulse(
        nextDeck,
        track.bpm,
        profile,
        track.durationSec,
        startOffset,
        track.toneSequence ?? options.fallbackSequence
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
        track.toneSequence ?? fallbackSequence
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
          track.toneSequence ?? fallbackSequence
        );
      }
    }
    this.emitSnapshot();
  }

  private emitSnapshot(): void {
    if (!this.decks) {
      this.onSnapshot?.({
        isPlaying: false,
        isLoading: this.isLoading,
        signalMode: 'idle',
        currentTimeSec: 0,
        durationSec: 0,
        isCrossfading: false,
        activeToneId: null,
        activeStepIndex: 0,
      });
      return;
    }

    const activeDeck = this.decks[this.activeDeckIdx];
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
    });
  }

  public dispose(): void {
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
