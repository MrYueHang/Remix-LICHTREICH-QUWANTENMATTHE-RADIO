import { getToneSpec30, playToneById, type ToneSpec30 } from './tones30';

export interface SequencePreset {
  id: string;
  label: string;
  bpm: number;
  steps: (number | null)[]; // null = Stille/Pause, 1..30 = Ton aus TONES_30
}

export const SEQUENCES_30: SequencePreset[] = [
  {
    id: 'seq-01-kater-124',
    label: 'BERLINER TECHNOFREUDE (124 BPM · TROCKEN)',
    bpm: 124,
    steps: [3, null, 7, null, 19, null, 8, 25, 3, null, 7, 13, 20, null, 8, null],
  },
  {
    id: 'seq-02-schnittkante-130',
    label: 'SCHNITTKANTE (130 BPM · REIBUNG)',
    bpm: 130,
    steps: [1, 9, 13, 10, 2, 9, 15, 11, 1, 9, 16, 10, 4, 14, 18, 28],
  },
  {
    id: 'seq-03-keller-85',
    label: 'TRIP-HOP KELLER (85 BPM · TIEF)',
    bpm: 85,
    steps: [1, null, null, 7, 20, null, 13, null, 2, null, 8, null, 22, 15, null, 26],
  },
  {
    id: 'seq-04-vorwaerts-145',
    label: 'VORWÄRTSDRANG (145 BPM · HART & KLAR)',
    bpm: 145,
    steps: [5, 10, 23, 11, 6, 10, 17, 12, 5, 10, 24, 11, 6, 16, 18, 30],
  },
  {
    id: 'seq-05-vollspektrum-30',
    label: 'VOLLSPEKTRUM +++30 (128 BPM · ALLE T01–T30)',
    bpm: 128,
    steps: [
      1, 7, 13, 19, 25, 2, 8, 14, 20, 26,
      3, 9, 15, 21, 27, 4, 10, 16, 22, 28,
      5, 11, 17, 23, 29, 6, 12, 18, 24, 30,
    ],
  },
];

export function buildFullSpectrum30Sequence(): number[] {
  // All 30 tones T01..T30 woven in rotating CORE -> GRID -> SHEAR -> PULSE -> CUE arcs
  const result: number[] = [];
  for (let i = 0; i < 6; i++) {
    result.push(1 + i); // CORE T01..T06
    result.push(7 + i); // GRID T07..T12
    result.push(13 + i); // SHEAR T13..T18
    result.push(19 + i); // PULSE T19..T24
    result.push(25 + i); // CUE T25..T30
  }
  return result;
}

export function getPresetById(presetId?: string): SequencePreset {
  return SEQUENCES_30.find((p) => p.id === presetId) ?? SEQUENCES_30[0];
}

export function triggerSequenceStep(
  ctx: AudioContext,
  sequence: (number | null)[],
  stepIndex: number,
  atTime: number,
  destination: AudioNode = ctx.destination
): ToneSpec30 | null {
  if (sequence.length === 0) return null;
  const toneId = sequence[stepIndex % sequence.length];
  if (toneId === null || toneId === undefined) {
    return null;
  }
  const spec = getToneSpec30(toneId);
  playToneById(ctx, spec.id, atTime, destination);
  return spec;
}
