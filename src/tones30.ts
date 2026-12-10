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
  { id: 1, code: 'T01', group: 'core', freq: 45, type: 'sine', dur: 0.16, gain: 0.28, pan: 0.0 },
  { id: 2, code: 'T02', group: 'core', freq: 50, type: 'sine', dur: 0.14, gain: 0.25, pan: -0.1 },
  { id: 3, code: 'T03', group: 'core', freq: 55, type: 'sine', dur: 0.15, gain: 0.26, pan: 0.1 },
  { id: 4, code: 'T04', group: 'core', freq: 58.27, type: 'triangle', dur: 0.12, gain: 0.22, pan: 0.0 },
  { id: 5, code: 'T05', group: 'core', freq: 61.74, type: 'sine', dur: 0.18, gain: 0.27, pan: -0.15 },
  { id: 6, code: 'T06', group: 'core', freq: 65.41, type: 'triangle', dur: 0.11, gain: 0.21, pan: 0.15 },

  // Block 2 (07-12): GRID — trockene Raster-Klicks & Transienten
  { id: 7, code: 'T07', group: 'grid', freq: 920, type: 'triangle', dur: 0.025, gain: 0.15, pan: -0.3 },
  { id: 8, code: 'T08', group: 'grid', freq: 1180, type: 'triangle', dur: 0.025, gain: 0.15, pan: 0.3 },
  { id: 9, code: 'T09', group: 'grid', freq: 1420, type: 'square', dur: 0.02, gain: 0.1, pan: 0.0 },
  { id: 10, code: 'T10', group: 'grid', freq: 1680, type: 'triangle', dur: 0.025, gain: 0.16, pan: -0.45 },
  { id: 11, code: 'T11', group: 'grid', freq: 1940, type: 'triangle', dur: 0.02, gain: 0.14, pan: 0.45 },
  { id: 12, code: 'T12', group: 'grid', freq: 2250, type: 'sine', dur: 0.02, gain: 0.12, pan: 0.0 },

  // Block 3 (13-18): SHEAR — Schnittkanten- & Reibungstöne
  { id: 13, code: 'T13', group: 'shear', freq: 146.83, type: 'sawtooth', dur: 0.09, gain: 0.13, pan: -0.5 },
  { id: 14, code: 'T14', group: 'shear', freq: 185.0, type: 'sawtooth', dur: 0.08, gain: 0.12, pan: 0.5 },
  { id: 15, code: 'T15', group: 'shear', freq: 233.08, type: 'sawtooth', dur: 0.09, gain: 0.13, pan: -0.25 },
  { id: 16, code: 'T16', group: 'shear', freq: 277.18, type: 'square', dur: 0.07, gain: 0.1, pan: 0.25 },
  { id: 17, code: 'T17', group: 'shear', freq: 311.13, type: 'sawtooth', dur: 0.08, gain: 0.12, pan: -0.6 },
  { id: 18, code: 'T18', group: 'shear', freq: 369.99, type: 'square', dur: 0.06, gain: 0.09, pan: 0.6 },

  // Block 4 (19-24): PULSE — treibende Mittel-Impulse
  { id: 19, code: 'T19', group: 'pulse', freq: 110.0, type: 'triangle', dur: 0.1, gain: 0.18, pan: 0.0 },
  { id: 20, code: 'T20', group: 'pulse', freq: 123.47, type: 'sine', dur: 0.11, gain: 0.19, pan: -0.2 },
  { id: 21, code: 'T21', group: 'pulse', freq: 130.81, type: 'triangle', dur: 0.09, gain: 0.17, pan: 0.2 },
  { id: 22, code: 'T22', group: 'pulse', freq: 164.81, type: 'sine', dur: 0.09, gain: 0.16, pan: -0.35 },
  { id: 23, code: 'T23', group: 'pulse', freq: 196.0, type: 'triangle', dur: 0.08, gain: 0.15, pan: 0.35 },
  { id: 24, code: 'T24', group: 'pulse', freq: 220.0, type: 'sine', dur: 0.08, gain: 0.15, pan: 0.0 },

  // Block 5 (25-30): CUE — trockene Sender-/Signal-Marks (ohne Gelaber)
  { id: 25, code: 'T25', group: 'cue', freq: 523.25, type: 'sine', dur: 0.12, gain: 0.15, pan: 0.0 },
  { id: 26, code: 'T26', group: 'cue', freq: 659.25, type: 'triangle', dur: 0.1, gain: 0.14, pan: -0.2 },
  { id: 27, code: 'T27', group: 'cue', freq: 783.99, type: 'sine', dur: 0.11, gain: 0.14, pan: 0.2 },
  { id: 28, code: 'T28', group: 'cue', freq: 880.0, type: 'triangle', dur: 0.12, gain: 0.15, pan: 0.0 },
  { id: 29, code: 'T29', group: 'cue', freq: 1046.5, type: 'sine', dur: 0.14, gain: 0.15, pan: -0.15 },
  { id: 30, code: 'T30', group: 'cue', freq: 1318.5, type: 'sine', dur: 0.16, gain: 0.14, pan: 0.15 },
];

export function getToneSpec30(id: number): ToneSpec30 {
  return TONES_30.find((t) => t.id === id) ?? TONES_30[0];
}

export function playToneById(
  ctx: AudioContext,
  id: number,
  atTime = ctx.currentTime,
  destination: AudioNode = ctx.destination
): ToneSpec30 {
  const spec = getToneSpec30(id);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;

  osc.type = spec.type;
  osc.frequency.setValueAtTime(spec.freq, atTime);
  osc.frequency.exponentialRampToValueAtTime(Math.max(28, spec.freq * 0.72), atTime + spec.dur);

  gain.gain.setValueAtTime(0.0001, atTime);
  gain.gain.linearRampToValueAtTime(spec.gain, atTime + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, atTime + spec.dur);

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
