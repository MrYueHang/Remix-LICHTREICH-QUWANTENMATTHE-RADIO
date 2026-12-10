import React, { useEffect, useState } from 'react';
import { Radio } from 'lucide-react';
import type { RadioChannel, RadioTrack, SignalSourceMode } from '../types/radio';
import { AsciiSpectrumVisualizer } from './AsciiSpectrumVisualizer';

interface CoverDisplayProps {
  channel: RadioChannel;
  track: RadioTrack | null;
  isPlaying: boolean;
  isCrossfading: boolean;
  signalMode: SignalSourceMode;
  activeToneLabel?: string;
  analyser: AnalyserNode | null;
  fullSpectrum: boolean;
  onToggleFullSpectrum: () => void;
}

export const CoverDisplay: React.FC<CoverDisplayProps> = ({
  channel,
  track,
  isPlaying,
  isCrossfading,
  signalMode,
  activeToneLabel,
  analyser,
  fullSpectrum,
  onToggleFullSpectrum,
}) => {
  const [imgError, setImgError] = useState(false);
  const coverSrc = track?.cover || channel.defaultCover;

  useEffect(() => {
    setImgError(false);
  }, [coverSrc]);

  const statusText = isPlaying ? channel.statusTag : 'STANDBY';
  const statusColor = isPlaying
    ? signalMode === 'synth-pulse'
      ? 'text-[#D98218]'
      : 'text-[#E13B22]'
    : 'text-[#A8A8A0]';

  return (
    <div className="flex flex-col border-b border-[#242422]">
      {/* Top Stage Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#242422] bg-[#111110]">
        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold text-[#F4F4F0]">
            {channel.band} {channel.frequency}
          </span>
          <span className="text-[#787872]" aria-hidden="true">/</span>
          <span className="text-[#A8A8A0]">{track?.bpm ?? '—'} BPM</span>
          {channel.vibe && (
            <>
              <span className="hidden sm:inline text-[#787872]" aria-hidden="true">/</span>
              <span className="hidden sm:inline text-[#787872]">{channel.vibe}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs">
          {isCrossfading && (
            <span className="text-[#D98218] font-medium">CROSSFADE</span>
          )}
          <span className={`font-semibold tracking-wider ${statusColor}`}>
            {isPlaying ? '● ' : '○ '}
            {statusText}
          </span>
        </div>
      </div>

      {/* Central Cover Stage */}
      <div className="p-4 sm:p-6 lg:p-8 bg-[#0A0A0A] flex items-center justify-center">
        <div className="relative w-full max-w-[480px] aspect-square border border-[#2C2C2A] bg-[#111110] overflow-hidden">
          {!imgError && coverSrc ? (
            <img
              src={coverSrc}
              alt={`${channel.name} — ${track?.title ?? 'Cover'}`}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover block"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#141412]">
              <Radio className="w-10 h-10 text-[#787872] mb-3" strokeWidth={1.5} />
              <p className="text-sm font-semibold text-[#F4F4F0]">{channel.name}</p>
              <p className="text-xs text-[#787872] mt-1">
                {channel.band} {channel.frequency} · {track?.bpm ?? 128} BPM
              </p>
            </div>
          )}

          {/* Geometric Bauhaus Corner Registration Marks */}
          <div className="pointer-events-none absolute top-2 left-2 w-3 h-3 border-t border-l border-[#F4F4F0]/70" />
          <div className="pointer-events-none absolute top-2 right-2 w-3 h-3 border-t border-r border-[#F4F4F0]/70" />

          {/* Measured Contrast Overlay Bar */}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/90 to-transparent pt-10 pb-3.5 px-4 border-t border-[#242422]/60">
            <div className="flex items-end justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-[#A8A8A0]">
                  <span className="font-semibold text-[#F4F4F0]">
                    {channel.band} {channel.frequency}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{track?.bpm ?? '—'} BPM</span>
                  <span aria-hidden="true">·</span>
                  <span className={statusColor}>{statusText}</span>
                </div>
                <h1 className="mt-1 text-base sm:text-lg font-semibold text-[#F4F4F0] truncate">
                  {track?.title ?? channel.name}
                </h1>
                <p className="text-xs text-[#A8A8A0] truncate">
                  {track?.artist ?? 'MrYueHang × HerrQünstla'} — {channel.name}
                </p>
              </div>
              {track?.isUploaded && (
                <span className="shrink-0 text-xs font-medium text-[#F4F4F0] border border-[#F4F4F0]/40 px-2 py-0.5 bg-[#0A0A0A]/80">
                  LOKAL
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Live IBM Plex Mono ASCII Terminal Audio Visualizer */}
      <AsciiSpectrumVisualizer
        analyser={analyser}
        isPlaying={isPlaying}
        signalMode={signalMode}
        activeToneLabel={activeToneLabel}
        fullSpectrum={fullSpectrum}
        onToggleFullSpectrum={onToggleFullSpectrum}
      />
    </div>
  );
};
