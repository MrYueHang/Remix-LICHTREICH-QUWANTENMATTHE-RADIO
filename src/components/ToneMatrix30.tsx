import React, { useState } from 'react';
import { TONES_30, type ToneGroup30, type ToneSpec30 } from '../tones30';
import {
  SEQUENCES_30,
  buildFullSpectrum30Sequence,
  type SequencePreset,
} from '../sequencer30';

interface ToneMatrix30Props {
  activeToneId: number | null;
  activeStepIndex: number;
  currentSequence: (number | null)[];
  isPlaying: boolean;
  onPreviewTone: (tone: ToneSpec30) => void;
  onSelectPreset: (preset: SequencePreset) => void;
  onToggleStepTone: (stepIndex: number, nextToneId: number | null) => void;
  onUpdateFullSequence: (nextSequence: (number | null)[]) => void;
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
  onUpdateFullSequence,
}) => {
  const [stepEditArmed, setStepEditArmed] = useState<boolean>(false);
  const [selectedStep, setSelectedStep] = useState<number>(0);

  const safeLen = Math.max(1, currentSequence.length);
  const clampedSelectedStep = selectedStep % safeLen;
  const is30Mode = currentSequence.length >= 30;

  const handleToneClick = (tone: ToneSpec30) => {
    onPreviewTone(tone);
    if (stepEditArmed) {
      onToggleStepTone(clampedSelectedStep, tone.id);
      setSelectedStep((clampedSelectedStep + 1) % safeLen);
    }
  };

  const handleToggleLength30 = () => {
    if (is30Mode) {
      onUpdateFullSequence(currentSequence.slice(0, 16));
      setSelectedStep(0);
    } else {
      const full30 = buildFullSpectrum30Sequence();
      const extended: (number | null)[] = Array.from({ length: 30 }, (_, idx) => {
        if (idx < currentSequence.length && currentSequence[idx] !== null) {
          return currentSequence[idx];
        }
        return full30[idx];
      });
      onUpdateFullSequence(extended);
    }
  };

  return (
    <section
      aria-label="30er-Ton-Matrix"
      className="border-b border-[#242422] bg-[#0A0A0A]"
    >
      {/* Header + Step-Edit Toggle */}
      <div className="px-4 py-2.5 border-b border-[#242422] bg-[#111110] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <h2 className="font-semibold tracking-wider text-[#F4F4F0]">
            30er-Ton-Matrix (T01–T30)
          </h2>
          <button
            type="button"
            onClick={() => setStepEditArmed((v) => !v)}
            aria-pressed={stepEditArmed}
            title="Wenn aktiv: angeklickter Ton wird direkt in den markierten Sequenz-Step geschrieben"
            className={`px-2 py-0.5 text-[10px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              stepEditArmed
                ? 'bg-[#D98218] border-[#D98218] text-[#0A0A0A]'
                : 'bg-[#0A0A0A] border-[#2C2C2A] text-[#A8A8A0] hover:text-[#F4F4F0]'
            }`}
          >
            {stepEditArmed
              ? `STEP-EDIT: S${String(clampedSelectedStep + 1).padStart(2, '0')} AUFNEHMEN`
              : 'STEP-EDIT: AUS'}
          </button>
        </div>
        <span className="text-xs text-[#A8A8A0] tabular-nums">
          Step {String((activeStepIndex % safeLen) + 1).padStart(2, '0')}/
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
                      onClick={() => handleToneClick(tone)}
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

      {/* 16 / 30-Step Sequence Strip + Preset Selector */}
      <div className="px-4 py-3 bg-[#0D0D0C] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#A8A8A0]">
              Sequenz-Raster
            </span>
            <button
              type="button"
              onClick={handleToggleLength30}
              className={`px-2 py-0.5 text-[10px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                is30Mode
                  ? 'bg-[#E13B22] border-[#E13B22] text-[#F4F4F0]'
                  : 'bg-[#111110] border-[#2C2C2A] text-[#D98218] hover:border-[#D98218]'
              }`}
              title="Zwischen 16-Step-Raster und voller 30-Ton-Sequenz (T01–T30) umschalten"
            >
              {is30Mode ? '+++30 AKTIV' : '+30 STEPS'}
            </button>
            <button
              type="button"
              onClick={() => onUpdateFullSequence(buildFullSpectrum30Sequence())}
              className="px-2 py-0.5 text-[10px] font-semibold border border-[#2C2C2A] bg-[#111110] text-[#F4F4F0] hover:border-[#F4F4F0] transition-colors cursor-pointer whitespace-nowrap"
              title="Schreibt alle 30 Töne (T01–T30) als rotierende Vollspektrum-Sequenz"
            >
              ALLE T01–T30
            </button>
          </div>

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

        <div className="grid grid-cols-6 sm:grid-cols-10 gap-1">
          {currentSequence.map((toneId, stepIdx) => {
            const isStepActive = isPlaying && activeStepIndex % safeLen === stepIdx;
            const isArmed = stepEditArmed && clampedSelectedStep === stepIdx;
            return (
              <button
                key={stepIdx}
                type="button"
                onClick={() => {
                  if (stepEditArmed) {
                    if (clampedSelectedStep === stepIdx && toneId !== null) {
                      onToggleStepTone(stepIdx, null);
                    } else {
                      setSelectedStep(stepIdx);
                    }
                    return;
                  }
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
                    : isArmed
                    ? 'bg-[#261A08] border-[#D98218] text-[#D98218]'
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
