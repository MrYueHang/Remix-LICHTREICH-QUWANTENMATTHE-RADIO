import React from 'react';
import { TONES_30, type ToneGroup30, type ToneSpec30 } from '../tones30';
import { SEQUENCES_30, type SequencePreset } from '../sequencer30';

interface ToneMatrix30Props {
  activeToneId: number | null;
  activeStepIndex: number;
  currentSequence: (number | null)[];
  isPlaying: boolean;
  onPreviewTone: (tone: ToneSpec30) => void;
  onSelectPreset: (preset: SequencePreset) => void;
  onToggleStepTone: (stepIndex: number, nextToneId: number | null) => void;
}

const GROUP_ORDER: { key: ToneGroup30; label: string }[] = [
  { key: 'core', label: 'CORE' },
  { key: 'grid', label: 'GRID' },
  { key: 'shear', label: 'SHEAR' },
  { key: 'pulse', label: 'PULSE' },
  { key: 'cue', label: 'CUE' },
];

export const ToneMatrix30: React.FC<ToneMatrix30Props> = ({
  activeToneId,
  activeStepIndex,
  currentSequence,
  isPlaying,
  onPreviewTone,
  onSelectPreset,
  onToggleStepTone,
}) => {
  return (
    <section
      aria-label="30er-Ton-Matrix"
      className="border-b border-[#242422] bg-[#0A0A0A]"
    >
      {/* Header + Preset Quick Switch */}
      <div className="px-4 py-2.5 border-b border-[#242422] bg-[#111110] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 text-xs">
          <h2 className="font-semibold tracking-wider text-[#F4F4F0]">
            30er-Ton-Matrix (T01–T30)
          </h2>
          <span className="text-[#787872]">· Anklicken zum Vorhören</span>
        </div>
        <span className="text-xs text-[#A8A8A0]">
          Step {String((activeStepIndex % Math.max(1, currentSequence.length)) + 1).padStart(2, '0')}/
          {String(currentSequence.length).padStart(2, '0')}
        </span>
      </div>

      {/* 5 Groups x 6 Tones Grid */}
      <div className="p-4 space-y-2 border-b border-[#242422]">
        {GROUP_ORDER.map((groupInfo) => {
          const tones = TONES_30.filter((t) => t.group === groupInfo.key);
          return (
            <div
              key={groupInfo.key}
              className="grid grid-cols-12 items-center gap-2"
            >
              <span className="col-span-2 text-[11px] font-semibold tracking-wider text-[#787872]">
                {groupInfo.label}
              </span>
              <div className="col-span-10 grid grid-cols-6 gap-1.5">
                {tones.map((tone) => {
                  const isLit = isPlaying && activeToneId === tone.id;
                  const inSequence = currentSequence.includes(tone.id);
                  return (
                    <button
                      key={tone.id}
                      type="button"
                      onClick={() => onPreviewTone(tone)}
                      title={`${tone.code} · ${tone.group.toUpperCase()} · ${tone.freq} Hz (${tone.type})`}
                      className={`px-1.5 py-2 text-center border transition-colors duration-75 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E13B22] ${
                        isLit
                          ? 'bg-[#E13B22] border-[#E13B22] text-[#F4F4F0]'
                          : inSequence
                          ? 'bg-[#171715] border-[#4A4A46] text-[#F4F4F0] hover:bg-[#F4F4F0] hover:text-[#0A0A0A]'
                          : 'bg-[#0D0D0C] border-[#242422] text-[#787872] hover:border-[#F4F4F0] hover:text-[#F4F4F0]'
                      }`}
                    >
                      <div className="text-[11px] font-semibold leading-none">
                        {tone.code}
                      </div>
                      <div
                        className={`mt-1 text-[10px] leading-none ${
                          isLit ? 'text-[#F4F4F0]' : 'text-[#787872]'
                        }`}
                      >
                        {Math.round(tone.freq)}Hz
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* 16-Step Sequence Strip + Preset Selector */}
      <div className="px-4 py-3 bg-[#0D0D0C] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#A8A8A0]">
            Sequenz-Raster (Klick = Pause / Ton)
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {SEQUENCES_30.map((preset, idx) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className="px-2 py-0.5 text-[11px] border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:border-[#F4F4F0] hover:text-[#F4F4F0] transition-colors cursor-pointer whitespace-nowrap"
                title={preset.label}
              >
                P{idx + 1} · {preset.bpm}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-8 sm:grid-cols-16 gap-1">
          {currentSequence.map((toneId, stepIdx) => {
            const isStepActive =
              isPlaying &&
              activeStepIndex % Math.max(1, currentSequence.length) === stepIdx;
            return (
              <button
                key={stepIdx}
                type="button"
                onClick={() => {
                  if (toneId !== null) {
                    onToggleStepTone(stepIdx, null);
                  } else {
                    const fallbackId = ((stepIdx * 3) % 30) + 1;
                    onToggleStepTone(stepIdx, fallbackId);
                  }
                }}
                title={`Step ${stepIdx + 1}: ${toneId ? `T${String(toneId).padStart(2, '0')}` : 'Pause'}`}
                className={`py-1.5 text-[10px] font-semibold border text-center transition-colors cursor-pointer ${
                  isStepActive
                    ? 'bg-[#E13B22] border-[#E13B22] text-[#F4F4F0]'
                    : toneId !== null
                    ? 'bg-[#191917] border-[#3A3A36] text-[#F4F4F0] hover:border-[#F4F4F0]'
                    : 'bg-[#0A0A0A] border-[#1E1E1C] text-[#52524E] hover:border-[#787872]'
                }`}
              >
                {toneId !== null ? `T${String(toneId).padStart(2, '0')}` : '—'}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
