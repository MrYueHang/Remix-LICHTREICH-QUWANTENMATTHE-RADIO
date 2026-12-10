import React, { useEffect, useRef, useState } from 'react';
import type { SignalSourceMode } from '../types/radio';

interface AsciiSpectrumVisualizerProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  signalMode: SignalSourceMode;
  activeToneLabel?: string;
  fullSpectrum: boolean;
  onToggleFullSpectrum: () => void;
}

const BAND_COUNT = 40;
const ROW_COUNT = 8;

interface VisualizerFrame {
  rows: string[];
  subPct: number;
  lowMidPct: number;
  hiMidPct: number;
  airPct: number;
  peakChar: string;
  hasEnergy: boolean;
}

const IDLE_FRAME: VisualizerFrame = {
  rows: Array.from({ length: ROW_COUNT }, (_, rowIdx) =>
    rowIdx === ROW_COUNT - 1 ? '·'.repeat(BAND_COUNT) : ' '.repeat(BAND_COUNT)
  ),
  subPct: 0,
  lowMidPct: 0,
  hiMidPct: 0,
  airPct: 0,
  peakChar: '·',
  hasEnergy: false,
};

function buildAsciiRows(levels: number[], peaks: number[]): string[] {
  const rows: string[] = [];
  for (let r = ROW_COUNT - 1; r >= 0; r--) {
    const rowMin = r / ROW_COUNT;
    const rowMax = (r + 1) / ROW_COUNT;
    let line = '';
    for (let c = 0; c < BAND_COUNT; c++) {
      const val = levels[c] ?? 0;
      const peak = peaks[c] ?? 0;
      if (val >= rowMax) {
        line += '█';
      } else if (val > rowMin) {
        const frac = (val - rowMin) / (rowMax - rowMin);
        if (frac > 0.72) line += '▓';
        else if (frac > 0.42) line += '▒';
        else line += '░';
      } else if (peak >= rowMin && peak < rowMax && peak > 0.06) {
        line += '─';
      } else {
        line += r === 0 ? '·' : ' ';
      }
    }
    rows.push(line);
  }
  return rows;
}

export const AsciiSpectrumVisualizer: React.FC<AsciiSpectrumVisualizerProps> = ({
  analyser,
  isPlaying,
  signalMode,
  activeToneLabel,
  fullSpectrum,
  onToggleFullSpectrum,
}) => {
  const [frame, setFrame] = useState<VisualizerFrame>(IDLE_FRAME);
  const peaksRef = useRef<number[]>(new Array(BAND_COUNT).fill(0));

  useEffect(() => {
    if (!analyser) {
      peaksRef.current.fill(0);
      setFrame(IDLE_FRAME);
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const bins = new Uint8Array(analyser.frequencyBinCount);
    const sampleRate = analyser.context.sampleRate || 48000;
    const nyquist = sampleRate * 0.5;
    const minHz = 32;
    const maxHz = Math.min(16500, nyquist * 0.92);

    let rafId = 0;
    let lastRender = 0;

    const sample = (timestamp: number) => {
      if (timestamp - lastRender >= 40) {
        lastRender = timestamp;
        analyser.getByteFrequencyData(bins);

        const levels: number[] = new Array(BAND_COUNT).fill(0);

        for (let i = 0; i < BAND_COUNT; i++) {
          const f0 = minHz * Math.pow(maxHz / minHz, i / BAND_COUNT);
          const f1 = minHz * Math.pow(maxHz / minHz, (i + 1) / BAND_COUNT);
          const b0 = Math.max(1, Math.floor((f0 / nyquist) * bins.length));
          const b1 = Math.max(b0 + 1, Math.min(bins.length, Math.ceil((f1 / nyquist) * bins.length)));

          let peakBin = 0;
          let sum = 0;
          for (let b = b0; b < b1; b++) {
            const v = bins[b];
            sum += v;
            if (v > peakBin) peakBin = v;
          }
          const avg = sum / Math.max(1, b1 - b0);
          // Blend average + peak so high narrow synth harmonics stay crisp and visible
          const combined = (avg * 0.6 + peakBin * 0.4) / 255;
          // Gentle high-frequency tilt compensation for visual balance across 32Hz..16kHz
          const tilt = 0.92 + (i / BAND_COUNT) * 0.32;
          const level = Math.min(1, combined * tilt);

          levels[i] = level;
          peaksRef.current[i] = Math.max(level, peaksRef.current[i] - 0.032);
        }

        const avgRange = (from: number, to: number) => {
          let total = 0;
          for (let i = from; i < to; i++) total += levels[i];
          return Math.round((total / Math.max(1, to - from)) * 100);
        };

        const subPct = avgRange(0, 8);
        const lowMidPct = avgRange(8, 18);
        const hiMidPct = avgRange(18, 30);
        const airPct = avgRange(30, BAND_COUNT);
        const maxLevel = Math.max(...levels, ...peaksRef.current);

        setFrame({
          rows: buildAsciiRows(levels, peaksRef.current),
          subPct,
          lowMidPct,
          hiMidPct,
          airPct,
          peakChar: maxLevel > 0.74 ? '█' : maxLevel > 0.38 ? '▓' : maxLevel > 0.08 ? '░' : '·',
          hasEnergy: maxLevel > 0.03,
        });
      }

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(sample);
      }
    };

    rafId = window.requestAnimationFrame(sample);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [analyser, isPlaying]);

  const activeVisual = isPlaying || frame.hasEnergy;
  const accentClass =
    signalMode === 'synth-pulse' && activeVisual
      ? 'text-[#D98218]'
      : activeVisual
      ? 'text-[#F4F4F0]'
      : 'text-[#52524E]';

  return (
    <div
      aria-label="Vollspektrum Frequenz-Analyzer"
      className="px-4 py-3 border-t border-[#242422] bg-[#0D0D0C] font-mono select-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#787872] mb-2">
        <div className="flex items-center gap-2">
          <span>
            {signalMode === 'audio'
              ? 'SIGNAL: AUDIO-STREAM'
              : signalMode === 'synth-pulse'
              ? 'SIGNAL: TONES_30'
              : frame.hasEnergy
              ? 'SIGNAL: PREVIEW'
              : 'SIGNAL: BEREIT'}
          </span>
          {activeToneLabel && activeVisual && (
            <span className="text-[#D98218]">· {activeToneLabel}</span>
          )}
          <button
            type="button"
            onClick={onToggleFullSpectrum}
            aria-pressed={fullSpectrum}
            className={`px-1.5 py-0.5 text-[10px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              fullSpectrum
                ? 'bg-[#D98218] border-[#D98218] text-[#0A0A0A]'
                : 'bg-[#111110] border-[#2C2C2A] text-[#A8A8A0] hover:text-[#F4F4F0]'
            }`}
          >
            {fullSpectrum ? 'VOLLSPEKTRUM: AN' : 'VOLLSPEKTRUM: AUS'}
          </button>
        </div>

        <div className="flex items-center gap-2.5 tabular-nums">
          <span>SUB {String(frame.subPct).padStart(2, '0')}%</span>
          <span>LOW {String(frame.lowMidPct).padStart(2, '0')}%</span>
          <span>MID {String(frame.hiMidPct).padStart(2, '0')}%</span>
          <span>AIR {String(frame.airPct).padStart(2, '0')}%</span>
          <span className={activeVisual ? 'text-[#E13B22]' : 'text-[#52524E]'}>
            PK {frame.peakChar}
          </span>
        </div>
      </div>

      <pre
        className={`w-full font-mono text-[10px] sm:text-xs leading-[1.12] tracking-[0.06em] overflow-hidden ${accentClass}`}
      >
        {frame.rows.join('\n')}
      </pre>

      <div className="mt-1.5 flex items-center justify-between text-[9px] text-[#52524E] tracking-wider">
        <span>32Hz · CORE</span>
        <span>120Hz · PULSE</span>
        <span>450Hz · SHEAR</span>
        <span>2.8kHz · GRID</span>
        <span>16kHz · AIR</span>
      </div>
    </div>
  );
};
