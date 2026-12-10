import React from 'react';
import type {
  GrooveStyle,
  SpurLaneId,
  SpurMixerState,
} from '../types/radio';

interface DjSpurMixerProps {
  intensity: 1 | 2 | 3 | 4;
  drive: number;
  grooveStyle: GrooveStyle;
  resolvedGroove: Exclude<GrooveStyle, 'auto'>;
  laneMixer: SpurMixerState;
  laneActive: Record<SpurLaneId, boolean>;
  currentSequence: (number | null)[];
  activeStepIndex: number;
  isPlaying: boolean;
  onChangeIntensity: (level: 1 | 2 | 3 | 4) => void;
  onChangeDrive: (drive: number) => void;
  onChangeGrooveStyle: (style: GrooveStyle) => void;
  onChangeLane: (lane: SpurLaneId, patch: Partial<{ muted: boolean; level: number }>) => void;
}

const INTENSITY_LEVELS: { level: 1 | 2 | 3 | 4; label: string }[] = [
  { level: 1, label: 'I · KERN' },
  { level: 2, label: 'II · RASTER' },
  { level: 3, label: 'III · DRUCK' },
  { level: 4, label: 'IV · VOLL' },
];

const GROOVE_OPTIONS: { style: GrooveStyle; label: string }[] = [
  { style: 'auto', label: 'AUTO' },
  { style: 'techno', label: 'TECHNO' },
  { style: 'industrial', label: 'INDUSTRIAL' },
  { style: 'triphop', label: 'TRIP-HOP' },
  { style: 'hiphop', label: 'HIP-HOP' },
  { style: 'skabruch', label: 'SKA' },
];

const LANE_DEFS: { id: SpurLaneId; num: string; name: string; range: string }[] = [
  { id: 'core', num: '01', name: 'CORE / SUB', range: 'Kick & T01–06' },
  { id: 'grid', num: '02', name: 'GRID / PERC', range: 'Hat/Snare & T07–12' },
  { id: 'shear', num: '03', name: 'SHEAR / IND', range: 'Reibung & T13–18' },
  { id: 'pulse', num: '04', name: 'PULSE / CUE', range: 'Impuls & T19–30' },
];

function isLaneStepActiveInPattern(
  lane: SpurLaneId,
  stepIdx: number,
  toneId: number | null,
  groove: Exclude<GrooveStyle, 'auto'>,
  intensity: 1 | 2 | 3 | 4
): boolean {
  if (toneId !== null) {
    if (lane === 'core' && toneId <= 6) return true;
    if (lane === 'grid' && toneId >= 7 && toneId <= 12) return true;
    if (lane === 'shear' && toneId >= 13 && toneId <= 18) return true;
    if (lane === 'pulse' && toneId >= 19) return true;
  }
  if (intensity < 2) return false;
  const s = stepIdx % 16;

  if (groove === 'techno' || groove === 'industrial') {
    const isInd = groove === 'industrial';
    if (lane === 'core') return s % 4 === 0 || (isInd && intensity >= 4 && s === 14);
    if (lane === 'grid') {
      return (
        s % 4 === 2 ||
        (intensity >= 3 && (s === 4 || s === 12)) ||
        (intensity >= 4 && s % 2 === 1)
      );
    }
    if (lane === 'shear') {
      return intensity >= 3 && (isInd ? s === 2 || s === 10 || s === 14 : s === 10);
    }
    if (lane === 'pulse') return intensity >= 4 && (s === 3 || s === 6 || s === 11 || s === 15);
  }

  if (groove === 'triphop' || groove === 'hiphop') {
    if (lane === 'core') {
      return s === 0 || s === 6 || s === 10 || (groove === 'hiphop' && intensity >= 3 && s === 14);
    }
    if (lane === 'grid') return s === 4 || s === 12 || s % 2 === 0;
    if (lane === 'shear') return intensity >= 3 && (s === 7 || s === 15);
    if (lane === 'pulse') return intensity >= 3 && (s === 0 || s === 10);
  }

  if (groove === 'skabruch') {
    if (lane === 'core') return s % 4 === 0;
    if (lane === 'grid') return intensity >= 3 && (s === 4 || s === 12);
    if (lane === 'shear' || lane === 'pulse') return s % 4 === 2;
  }

  return false;
}

export const DjSpurMixer: React.FC<DjSpurMixerProps> = ({
  intensity,
  drive,
  grooveStyle,
  resolvedGroove,
  laneMixer,
  laneActive,
  currentSequence,
  activeStepIndex,
  isPlaying,
  onChangeIntensity,
  onChangeDrive,
  onChangeGrooveStyle,
  onChangeLane,
}) => {
  const seqLen = Math.max(1, currentSequence.length);
  const currentStep = activeStepIndex % seqLen;
  const pageStart = Math.floor(currentStep / 16) * 16;
  const currentStepInPage = currentStep - pageStart;

  return (
    <section aria-label="DJ-Tool 4-Spur-Mixer" className="border-b border-[#242422] bg-[#0A0A0A]">
      {/* Header + Steigerung */}
      <div className="px-4 py-2.5 border-b border-[#242422] bg-[#111110] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <h2 className="font-semibold tracking-wider text-[#F4F4F0]">
            4-Spur DJ-Mixer
          </h2>
          <span className="text-[#787872]">
            · Groove: <strong className="text-[#D98218] uppercase">{resolvedGroove}</strong>
          </span>
        </div>

        <div className="flex items-center gap-1">
          <span className="text-[11px] text-[#787872] mr-1">Steigerung:</span>
          {INTENSITY_LEVELS.map((item) => {
            const active = intensity === item.level;
            return (
              <button
                key={item.level}
                type="button"
                onClick={() => onChangeIntensity(item.level)}
                aria-pressed={active}
                className={`px-2 py-0.5 text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#E13B22] border-[#E13B22] text-[#F4F4F0]'
                    : 'bg-[#0A0A0A] border-[#2C2C2A] text-[#A8A8A0] hover:border-[#F4F4F0] hover:text-[#F4F4F0]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Groove Style + Industrial Drive Bar */}
      <div className="px-4 py-2.5 border-b border-[#242422] bg-[#0D0D0C] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1">
          {GROOVE_OPTIONS.map((opt) => {
            const active = grooveStyle === opt.style;
            return (
              <button
                key={opt.style}
                type="button"
                onClick={() => onChangeGrooveStyle(opt.style)}
                aria-pressed={active}
                className={`px-2 py-1 text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#F4F4F0] border-[#F4F4F0] text-[#0A0A0A]'
                    : 'bg-[#111110] border-[#2C2C2A] text-[#A8A8A0] hover:text-[#F4F4F0]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 min-w-[180px]">
          <label htmlFor="dj-drive-slider" className="text-[11px] text-[#A8A8A0] whitespace-nowrap">
            Drive {Math.round(drive * 100)}%
          </label>
          <input
            id="dj-drive-slider"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={drive}
            onChange={(e) => onChangeDrive(Number(e.target.value))}
            className="bauhaus-slider w-24"
          />
        </div>
      </div>

      {/* 4 Parallel Track Lanes */}
      <div className="divide-y divide-[#1C1C1A]">
        {LANE_DEFS.map((lane) => {
          const cfg = laneMixer[lane.id];
          const isHit = isPlaying && laneActive[lane.id];
          return (
            <div
              key={lane.id}
              className={`px-4 py-2 grid grid-cols-12 items-center gap-2 ${
                cfg.muted ? 'bg-[#080808] opacity-55' : 'bg-[#0A0A0A]'
              }`}
            >
              {/* Lane Label */}
              <div className="col-span-4 sm:col-span-3 flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className={`inline-block w-2.5 h-2.5 shrink-0 border ${
                    isHit
                      ? 'bg-[#E13B22] border-[#E13B22]'
                      : cfg.muted
                      ? 'bg-transparent border-[#3A3A36]'
                      : 'bg-[#242422] border-[#3A3A36]'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#F4F4F0] truncate">
                    {lane.num} {lane.name}
                  </div>
                  <div className="text-[10px] text-[#787872] truncate">{lane.range}</div>
                </div>
              </div>

              {/* 16-Step Lane Pattern Visualization */}
              <div className="col-span-8 sm:col-span-6 grid grid-cols-16 gap-0.5">
                {Array.from({ length: 16 }, (_, sIdx) => {
                  const actualIdx = pageStart + sIdx;
                  const inBounds = actualIdx < seqLen;
                  const toneId = inBounds ? (currentSequence[actualIdx] ?? null) : null;
                  const activeCell =
                    inBounds &&
                    isLaneStepActiveInPattern(
                      lane.id,
                      actualIdx,
                      toneId,
                      resolvedGroove,
                      intensity
                    );
                  const isPlayhead = isPlaying && inBounds && currentStepInPage === sIdx;
                  return (
                    <div
                      key={sIdx}
                      className={`h-4 border transition-colors ${
                        isPlayhead && activeCell && !cfg.muted
                          ? 'bg-[#E13B22] border-[#F4F4F0]'
                          : isPlayhead
                          ? 'bg-[#2C2C2A] border-[#F4F4F0]'
                          : activeCell && !cfg.muted
                          ? lane.id === 'shear'
                            ? 'bg-[#D98218]/70 border-[#D98218]'
                            : 'bg-[#F4F4F0]/80 border-[#A8A8A0]'
                          : 'bg-[#111110] border-[#1E1E1C]'
                      }`}
                    />
                  );
                })}
              </div>

              {/* Mute + Level */}
              <div className="col-span-12 sm:col-span-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onChangeLane(lane.id, { muted: !cfg.muted })}
                  className={`px-2 py-0.5 text-[10px] font-semibold border cursor-pointer whitespace-nowrap ${
                    cfg.muted
                      ? 'bg-[#E13B22] border-[#E13B22] text-[#F4F4F0]'
                      : 'bg-[#111110] border-[#2C2C2A] text-[#A8A8A0] hover:text-[#F4F4F0]'
                  }`}
                >
                  {cfg.muted ? 'MUTED' : 'ON'}
                </button>
                <input
                  type="range"
                  aria-label={`${lane.name} Pegel`}
                  min={0}
                  max={1}
                  step={0.05}
                  value={cfg.level}
                  onChange={(e) => onChangeLane(lane.id, { level: Number(e.target.value) })}
                  className="bauhaus-slider w-16"
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
