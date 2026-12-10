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
];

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
  if (toneId === null || toneId === undefined) return null;
  const spec = getToneSpec30(toneId);
  playToneById(ctx, spec.id, atTime, destination);
  return spec;
}
