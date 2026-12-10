import type {
  CrossfaderCurve,
  DeckEqState,
  DeckId,
  TransitionBars,
  TransitionStyle,
} from '../types/radio';

export const DEFAULT_DECK_EQ: DeckEqState = {
  low: 0.5,
  mid: 0.5,
  high: 0.5,
  filter: 0.5,
};

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.max(0, Math.min(1, value));
}

/**
 * Mixxx-style crossfader gain law:
 * - 'smooth': Equal-power sin/cos curve (constant perceived loudness through center)
 * - 'cut': Fast cut-in scratch/drop curve (both full in center, crisp cut at extremes)
 */
export function computeCrossfaderGains(
  position: number,
  curve: CrossfaderCurve
): { gainA: number; gainB: number } {
  const p = clamp01(position);
  if (curve === 'cut') {
    const gainA = p <= 0.85 ? 1 : Math.max(0, (1 - p) / 0.15);
    const gainB = p >= 0.15 ? 1 : Math.max(0, p / 0.15);
    return { gainA, gainB };
  }
  return {
    gainA: Math.cos(p * Math.PI * 0.5),
    gainB: Math.sin(p * Math.PI * 0.5),
  };
}

/**
 * 3-band DJ EQ mapping (0..1):
 * - 0.00 -> -26 dB (full DJ kill)
 * - 0.50 ->   0 dB (unity)
 * - 1.00 ->  +6 dB (boost)
 */
export function eqNormalizedToDb(val: number): number {
  const v = clamp01(val);
  if (v <= 0.02) return -26;
  if (v < 0.5) {
    const ratio = v / 0.5;
    return -24 * Math.pow(1 - ratio, 1.35);
  }
  return ((v - 0.5) / 0.5) * 6;
}

/**
 * djay / Mixxx-style bipolar single-knob filter:
 * - center (0.46..0.54): bypass
 * - left (<0.46): resonant Low-Pass sweep (140 Hz .. 14 kHz)
 * - right (>0.54): resonant High-Pass sweep (60 Hz .. 6.5 kHz)
 */
export function computeBipolarFilterParams(val: number): {
  mode: 'bypass' | 'lowpass' | 'highpass';
  type: BiquadFilterType;
  frequency: number;
  q: number;
} {
  const v = clamp01(val);
  if (v >= 0.46 && v <= 0.54) {
    return { mode: 'bypass', type: 'lowpass', frequency: 20000, q: 0.707 };
  }
  if (v < 0.46) {
    const t = v / 0.46; // 0 = deepest LPF, 1 = open
    const freq = 140 * Math.pow(14000 / 140, t);
    return { mode: 'lowpass', type: 'lowpass', frequency: freq, q: 1.75 };
  }
  const t = (v - 0.54) / 0.46; // 0 = open, 1 = tightest HPF
  const freq = 60 * Math.pow(6500 / 60, t);
  return { mode: 'highpass', type: 'highpass', frequency: freq, q: 1.75 };
}

export function computeBeatPhase(
  timeSec: number,
  bpm: number
): { beatFloat: number; beatPhase: number; barBeat: 1 | 2 | 3 | 4 } {
  const safeBpm = Math.max(40, Math.min(220, bpm || 124));
  const beatDuration = 60 / safeBpm;
  const beatFloat = Math.max(0, timeSec) / beatDuration;
  const beatPhase = beatFloat - Math.floor(beatFloat);
  const barBeat = ((Math.floor(beatFloat) % 4) + 1) as 1 | 2 | 3 | 4;
  return { beatFloat, beatPhase, barBeat };
}

/**
 * Aligns slave deck's sub-beat phase to master deck's beat phase when SYNC is pressed.
 */
export function computeSyncedPhaseOffsetSec(
  masterTimeSec: number,
  masterBpm: number,
  slaveTimeSec: number,
  targetBpm: number
): number {
  const safeTargetBpm = Math.max(40, Math.min(220, targetBpm || 124));
  const masterPhase = computeBeatPhase(masterTimeSec, masterBpm).beatPhase;
  const targetBeatSec = 60 / safeTargetBpm;
  const currentBeatIdx = Math.floor(Math.max(0, slaveTimeSec) / targetBeatSec);
  const candidate = (currentBeatIdx + masterPhase) * targetBeatSec;
  return Math.max(0, candidate);
}

export interface AutoTransitionFrame {
  crossfader: number;
  fromEq: Partial<DeckEqState>;
  toEq: Partial<DeckEqState>;
}

/**
 * DJ.Studio-inspired musical auto-transition curve evaluator:
 * - 'blend': smooth equal crossfader sweep with neutral EQ recovery on target
 * - 'bass-swap': incoming Low starts cut (0.08), swaps cleanly with outgoing Low at progress 0.5
 * - 'filter-drop': outgoing sweeps HPF upward to tension peak at 0.55 then drops out as target enters
 */
export function evaluateAutoTransitionFrame(
  fromDeck: DeckId,
  toDeck: DeckId,
  style: TransitionStyle,
  rawProgress: number
): AutoTransitionFrame {
  const p = clamp01(rawProgress);
  const targetStart = fromDeck === 'A' ? 0 : 1;
  const targetEnd = toDeck === 'B' ? 1 : 0;
  // Subtle S-curve for musical crossfader feel
  const smoothP = p * p * (3 - 2 * p);
  const crossfader = targetStart + (targetEnd - targetStart) * smoothP;

  if (style === 'bass-swap') {
    const swapped = p >= 0.5;
    return {
      crossfader,
      fromEq: {
        low: swapped ? 0.08 : 0.5,
      },
      toEq: {
        low: swapped ? 0.5 : 0.08,
        filter: 0.5,
      },
    };
  }

  if (style === 'filter-drop') {
    // Outgoing rises into HPF (0.5 -> 0.84) until drop at 0.65; incoming opens from LPF (0.28 -> 0.5)
    const fromFilter = 0.5 + Math.min(1, p / 0.75) * 0.34;
    const toFilter = p < 0.45 ? 0.28 + (p / 0.45) * 0.22 : 0.5;
    return {
      crossfader,
      fromEq: {
        filter: fromFilter,
        low: p >= 0.6 ? 0.15 : 0.5,
      },
      toEq: {
        filter: toFilter,
        low: p >= 0.45 ? 0.5 : 0.22,
      },
    };
  }

  return {
    crossfader,
    fromEq: {},
    toEq: {
      low: 0.5,
      mid: 0.5,
      high: 0.5,
      filter: 0.5,
    },
  };
}

export function transitionDurationSec(bars: TransitionBars, bpm: number): number {
  const safeBpm = Math.max(60, Math.min(180, bpm || 124));
  const beats = bars * 4;
  return beats * (60 / safeBpm);
}
