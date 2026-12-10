import React, { useEffect, useRef, useState } from 'react';
import type { SignalSourceMode } from '../types/radio';

interface AsciiSpectrumVisualizerProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  signalMode: SignalSourceMode;
  activeToneLabel?: string;
}

const BAND_COUNT = 28;
const ROW_COUNT = 5;

interface VisualizerFrame {
  rows: string[];
  lowPct: number;
  midPct: number;
  highPct: number;
  peakChar: string;
}

const IDLE_FRAME: VisualizerFrame = {
  rows: Array.from({ length: ROW_COUNT }, (_, rowIdx) =>
    rowIdx === ROW_COUNT - 1 ? '·'.repeat(BAND_COUNT) : ' '.repeat(BAND_COUNT)
  ),
  lowPct: 0,
  midPct: 0,
  highPct: 0,
  peakChar: '·',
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
        if (frac > 0.7) line += '▓';
        else if (frac > 0.4) line += '▒';
        else line += '░';
      } else if (peak >= rowMin && peak < rowMax && peak > 0.08) {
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
}) => {
  const [frame, setFrame] = useState<VisualizerFrame>(IDLE_FRAME);
  const peaksRef = useRef<number[]>(new Array(BAND_COUNT).fill(0));

  useEffect(() => {
    if (!analyser || !isPlaying) {
      peaksRef.current.fill(0);
      setFrame(IDLE_FRAME);
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const bins = new Uint8Array(analyser.frequencyBinCount);
    let rafId = 0;
    let lastRender = 0;

    const sample = (timestamp: number) => {
      if (timestamp - lastRender >= 45) {
        lastRender = timestamp;
        analyser.getByteFrequencyData(bins);

        const usableBins = Math.max(BAND_COUNT, Math.floor(bins.length * 0.65));
        const levels: number[] = new Array(BAND_COUNT).fill(0);

        for (let i = 0; i < BAND_COUNT; i++) {
          const start = Math.floor((i / BAND_COUNT) * usableBins);
          const end = Math.max(start + 1, Math.floor(((i + 1) / BAND_COUNT) * usableBins));
          let sum = 0;
          for (let b = start; b < end; b++) {
            sum += bins[b];
          }
          const avg = sum / (end - start) / 255;
          levels[i] = avg;
          peaksRef.current[i] = Math.max(avg, peaksRef.current[i] - 0.035);
        }

        const avgRange = (from: number, to: number) => {
          let total = 0;
          for (let i = from; i < to; i++) total += levels[i];
          return Math.round((total / Math.max(1, to - from)) * 100);
        };

        const lowPct = avgRange(0, 7);
        const midPct = avgRange(7, 18);
        const highPct = avgRange(18, BAND_COUNT);
        const maxLevel = Math.max(...levels);

        setFrame({
          rows: buildAsciiRows(levels, peaksRef.current),
          lowPct,
          midPct,
          highPct,
          peakChar: maxLevel > 0.72 ? '█' : maxLevel > 0.35 ? '▓' : '░',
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

  const accentClass =
    signalMode === 'synth-pulse'
      ? 'text-[#D98218]'
      : isPlaying
      ? 'text-[#F4F4F0]'
      : 'text-[#52524E]';

  return (
    <div
      aria-label="ASCII Frequenz-Analyzer"
      className="px-4 py-3 border-t border-[#242422] bg-[#0D0D0C] font-mono select-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#787872] mb-2">
        <div className="flex items-center gap-2.5">
          <span>
            {signalMode === 'audio'
              ? 'SIGNAL: AUDIO-STREAM'
              : signalMode === 'synth-pulse'
              ? 'SIGNAL: TONES_30'
              : 'SIGNAL: BEREIT'}
          </span>
          {signalMode === 'synth-pulse' && activeToneLabel && isPlaying && (
            <span className="text-[#D98218]">· {activeToneLabel}</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span>SUB {String(frame.lowPct).padStart(2, '0')}%</span>
          <span>MID {String(frame.midPct).padStart(2, '0')}%</span>
          <span>HI {String(frame.highPct).padStart(2, '0')}%</span>
          <span className={isPlaying ? 'text-[#E13B22]' : 'text-[#52524E]'}>
            PK {frame.peakChar}
          </span>
        </div>
      </div>

      <pre
        className={`font-mono text-[11px] sm:text-xs leading-[1.15] tracking-[0.14em] overflow-hidden ${accentClass}`}
      >
        {frame.rows.join('\n')}
      </pre>
    </div>
  );
};
