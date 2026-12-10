export type ToneGroup30 = 'core' | 'grid' | 'shear' | 'pulse' | 'cue';

export interface ToneSpec30 {
  id: number; // 1..30
  code: string; // e.g. "T01"
  group: ToneGroup30;
  freq: number; // Hz
  type: OscillatorType;
  dur: number; // Sekunden
  gain: number; // 0..1
  pan: number; // -1..1
}

export const TONES_30: ToneSpec30[] = [
  // Block 1 (01-06): CORE — tiefer Sub-Anker
  { id: 1, code: 'T01', group: 'core', freq: 45, type: 'sine', dur: 0.22, gain: 0.34, pan: 0.0 },
  { id: 2, code: 'T02', group: 'core', freq: 50, type: 'sine', dur: 0.2, gain: 0.31, pan: -0.08 },
  { id: 3, code: 'T03', group: 'core', freq: 55, type: 'sine', dur: 0.21, gain: 0.32, pan: 0.08 },
  { id: 4, code: 'T04', group: 'core', freq: 58.27, type: 'triangle', dur: 0.17, gain: 0.28, pan: 0.0 },
  { id: 5, code: 'T05', group: 'core', freq: 61.74, type: 'sine', dur: 0.24, gain: 0.33, pan: -0.12 },
  { id: 6, code: 'T06', group: 'core', freq: 65.41, type: 'triangle', dur: 0.16, gain: 0.27, pan: 0.12 },

  // Block 2 (07-12): GRID — trockene Raster-Klicks & Transienten
  { id: 7, code: 'T07', group: 'grid', freq: 920, type: 'triangle', dur: 0.035, gain: 0.19, pan: -0.3 },
  { id: 8, code: 'T08', group: 'grid', freq: 1180, type: 'triangle', dur: 0.035, gain: 0.19, pan: 0.3 },
  { id: 9, code: 'T09', group: 'grid', freq: 1420, type: 'square', dur: 0.03, gain: 0.14, pan: 0.0 },
  { id: 10, code: 'T10', group: 'grid', freq: 1680, type: 'triangle', dur: 0.035, gain: 0.2, pan: -0.45 },
  { id: 11, code: 'T11', group: 'grid', freq: 1940, type: 'triangle', dur: 0.03, gain: 0.18, pan: 0.45 },
  { id: 12, code: 'T12', group: 'grid', freq: 2250, type: 'sine', dur: 0.03, gain: 0.16, pan: 0.0 },

  // Block 3 (13-18): SHEAR — Schnittkanten- & Reibungstöne
  { id: 13, code: 'T13', group: 'shear', freq: 146.83, type: 'sawtooth', dur: 0.13, gain: 0.18, pan: -0.45 },
  { id: 14, code: 'T14', group: 'shear', freq: 185.0, type: 'sawtooth', dur: 0.12, gain: 0.17, pan: 0.45 },
  { id: 15, code: 'T15', group: 'shear', freq: 233.08, type: 'sawtooth', dur: 0.13, gain: 0.18, pan: -0.25 },
  { id: 16, code: 'T16', group: 'shear', freq: 277.18, type: 'square', dur: 0.11, gain: 0.14, pan: 0.25 },
  { id: 17, code: 'T17', group: 'shear', freq: 311.13, type: 'sawtooth', dur: 0.12, gain: 0.17, pan: -0.55 },
  { id: 18, code: 'T18', group: 'shear', freq: 369.99, type: 'square', dur: 0.1, gain: 0.13, pan: 0.55 },

  // Block 4 (19-24): PULSE — treibende Mittel-Impulse
  { id: 19, code: 'T19', group: 'pulse', freq: 110.0, type: 'triangle', dur: 0.15, gain: 0.24, pan: 0.0 },
  { id: 20, code: 'T20', group: 'pulse', freq: 123.47, type: 'sine', dur: 0.16, gain: 0.25, pan: -0.2 },
  { id: 21, code: 'T21', group: 'pulse', freq: 130.81, type: 'triangle', dur: 0.14, gain: 0.23, pan: 0.2 },
  { id: 22, code: 'T22', group: 'pulse', freq: 164.81, type: 'sine', dur: 0.14, gain: 0.22, pan: -0.35 },
  { id: 23, code: 'T23', group: 'pulse', freq: 196.0, type: 'triangle', dur: 0.13, gain: 0.21, pan: 0.35 },
  { id: 24, code: 'T24', group: 'pulse', freq: 220.0, type: 'sine', dur: 0.13, gain: 0.21, pan: 0.0 },

  // Block 5 (25-30): CUE — trockene Sender-/Signal-Marks (ohne Gelaber)
  { id: 25, code: 'T25', group: 'cue', freq: 523.25, type: 'sine', dur: 0.15, gain: 0.19, pan: 0.0 },
  { id: 26, code: 'T26', group: 'cue', freq: 659.25, type: 'triangle', dur: 0.13, gain: 0.18, pan: -0.2 },
  { id: 27, code: 'T27', group: 'cue', freq: 783.99, type: 'sine', dur: 0.14, gain: 0.18, pan: 0.2 },
  { id: 28, code: 'T28', group: 'cue', freq: 880.0, type: 'triangle', dur: 0.15, gain: 0.19, pan: 0.0 },
  { id: 29, code: 'T29', group: 'cue', freq: 1046.5, type: 'sine', dur: 0.17, gain: 0.19, pan: -0.15 },
  { id: 30, code: 'T30', group: 'cue', freq: 1318.5, type: 'sine', dur: 0.19, gain: 0.18, pan: 0.15 },
];

export function getToneSpec30(id: number): ToneSpec30 {
  return TONES_30.find((t) => t.id === id) ?? TONES_30[0];
}

const noiseBufferCache = new WeakMap<AudioContext, AudioBuffer>();

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const cached = noiseBufferCache.get(ctx);
  if (cached) return cached;
  const length = Math.floor(ctx.sampleRate * 0.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBufferCache.set(ctx, buffer);
  return buffer;
}

export function playToneById(
  ctx: AudioContext,
  id: number,
  atTime = ctx.currentTime,
  destination: AudioNode = ctx.destination,
  gainMultiplier = 1
): ToneSpec30 {
  const spec = getToneSpec30(id);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;

  osc.type = spec.type;
  osc.frequency.setValueAtTime(spec.freq, atTime);
  osc.frequency.exponentialRampToValueAtTime(Math.max(28, spec.freq * 0.68), atTime + spec.dur);

  const peakGain = Math.max(0.001, spec.gain * gainMultiplier);
  gain.gain.setValueAtTime(0.0001, atTime);
  gain.gain.linearRampToValueAtTime(peakGain, atTime + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, atTime + spec.dur);

  // Add subtle harmonic body for shear/core richness
  if (spec.group === 'shear' || spec.group === 'core') {
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = spec.group === 'shear' ? 'square' : 'sine';
    subOsc.frequency.setValueAtTime(spec.group === 'shear' ? spec.freq * 0.5 : spec.freq, atTime);
    subGain.gain.setValueAtTime(0.0001, atTime);
    subGain.gain.linearRampToValueAtTime(peakGain * 0.45, atTime + 0.005);
    subGain.gain.exponentialRampToValueAtTime(0.0001, atTime + spec.dur * 0.9);
    subOsc.connect(subGain);
    subGain.connect(panner ?? destination);
    subOsc.start(atTime);
    subOsc.stop(atTime + spec.dur + 0.02);
  }

  osc.connect(gain);
  if (panner) {
    panner.pan.setValueAtTime(spec.pan, atTime);
    gain.connect(panner);
    panner.connect(destination);
  } else {
    gain.connect(destination);
  }

  osc.start(atTime);
  osc.stop(atTime + spec.dur + 0.02);
  return spec;
}

export function playPunchKick(
  ctx: AudioContext,
  atTime: number,
  destination: AudioNode,
  opts: { baseFreq?: number; punchFreq?: number; dur?: number; gain?: number; drive?: number } = {}
): void {
  const baseFreq = opts.baseFreq ?? 44;
  const punchFreq = opts.punchFreq ?? 155;
  const dur = opts.dur ?? 0.24;
  const peak = opts.gain ?? 0.48;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(punchFreq, atTime);
  osc.frequency.exponentialRampToValueAtTime(baseFreq, atTime + 0.055);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, baseFreq * 0.8), atTime + dur);

  gain.gain.setValueAtTime(0.0001, atTime);
  gain.gain.linearRampToValueAtTime(peak, atTime + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, atTime + dur);

  osc.connect(gain);
  gain.connect(destination);
  osc.start(atTime);
  osc.stop(atTime + dur + 0.02);

  // Transient click for club definition
  if ((opts.drive ?? 0.3) > 0.15) {
    const click = ctx.createOscillator();
    const clickGain = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(1100, atTime);
    click.frequency.exponentialRampToValueAtTime(180, atTime + 0.018);
    clickGain.gain.setValueAtTime(peak * 0.32, atTime);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.02);
    click.connect(clickGain);
    clickGain.connect(destination);
    click.start(atTime);
    click.stop(atTime + 0.025);
  }
}

export function playSnareClap(
  ctx: AudioContext,
  atTime: number,
  destination: AudioNode,
  opts: { gain?: number; industrial?: boolean; swung?: boolean } = {}
): void {
  const peak = opts.gain ?? 0.28;
  const dur = opts.industrial ? 0.2 : 0.15;

  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(opts.industrial ? 1450 : 1850, atTime);
  filter.Q.setValueAtTime(opts.industrial ? 1.8 : 0.9, atTime);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, atTime);
  noiseGain.gain.linearRampToValueAtTime(peak, atTime + 0.003);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, atTime + dur);

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(destination);
  noise.start(atTime);
  noise.stop(atTime + dur + 0.02);

  // Snappy body tone
  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = opts.industrial ? 'square' : 'triangle';
  body.frequency.setValueAtTime(opts.industrial ? 210 : 185, atTime);
  body.frequency.exponentialRampToValueAtTime(95, atTime + 0.08);
  bodyGain.gain.setValueAtTime(peak * 0.55, atTime);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.09);
  body.connect(bodyGain);
  bodyGain.connect(destination);
  body.start(atTime);
  body.stop(atTime + 0.1);
}

export function playHiHat(
  ctx: AudioContext,
  atTime: number,
  destination: AudioNode,
  opts: { open?: boolean; gain?: number; pan?: number } = {}
): void {
  const dur = opts.open ? 0.14 : 0.042;
  const peak = opts.gain ?? 0.16;

  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(opts.open ? 5600 : 7200, atTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, atTime);
  gain.gain.linearRampToValueAtTime(peak, atTime + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, atTime + dur);

  const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  noise.connect(hp);
  hp.connect(gain);
  if (panner) {
    panner.pan.setValueAtTime(opts.pan ?? 0.15, atTime);
    gain.connect(panner);
    panner.connect(destination);
  } else {
    gain.connect(destination);
  }

  noise.start(atTime);
  noise.stop(atTime + dur + 0.02);
}

export function playIndustrialShear(
  ctx: AudioContext,
  atTime: number,
  destination: AudioNode,
  opts: { freq?: number; gain?: number; dur?: number; pan?: number } = {}
): void {
  const freq = opts.freq ?? 146.83;
  const dur = opts.dur ?? 0.16;
  const peak = opts.gain ?? 0.2;

  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = 'sawtooth';
  osc2.type = 'square';
  osc1.frequency.setValueAtTime(freq, atTime);
  osc2.frequency.setValueAtTime(freq * 1.015, atTime);

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(freq * 3.2, atTime);
  bp.frequency.exponentialRampToValueAtTime(freq * 1.1, atTime + dur);
  bp.Q.setValueAtTime(3.2, atTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, atTime);
  gain.gain.linearRampToValueAtTime(peak, atTime + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, atTime + dur);

  const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  osc1.connect(bp);
  osc2.connect(bp);
  bp.connect(gain);
  if (panner) {
    panner.pan.setValueAtTime(opts.pan ?? -0.2, atTime);
    gain.connect(panner);
    panner.connect(destination);
  } else {
    gain.connect(destination);
  }

  osc1.start(atTime);
  osc2.start(atTime);
  osc1.stop(atTime + dur + 0.02);
  osc2.stop(atTime + dur + 0.02);
}
