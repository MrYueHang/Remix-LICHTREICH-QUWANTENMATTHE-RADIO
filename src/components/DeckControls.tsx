import React from 'react';
import { Circle, Download, Pause, Play, Plus, SkipForward, Square, X } from 'lucide-react';
import type { RadioTrack, SignalSourceMode } from '../types/radio';
import type { JamContext } from '../utils/jamRelease';

export interface RecordedTakeInfo {
  id: string;
  url: string;
  filename: string;
  durationSec: number;
  sizeBytes: number;
  blob: Blob;
  context: JamContext;
}

interface DeckControlsProps {
  tracks: RadioTrack[];
  activeTrackIndex: number;
  isPlaying: boolean;
  isLoading: boolean;
  signalMode: SignalSourceMode;
  currentTimeSec: number;
  durationSec: number;
  bpm: number;
  crossfadeSec: number;
  volume: number;
  isRecording: boolean;
  recordingSec: number;
  lastRecording: RecordedTakeInfo | null;
  recordingError: string | null;
  jamMic: boolean;
  jamBusy: boolean;
  showRecordingControls?: boolean;
  onTogglePlay: () => void;
  onNextTrack: () => void;
  onSelectTrack: (index: number) => void;
  onSeek: (targetSec: number) => void;
  onChangeBpm: (bpm: number) => void;
  onChangeCrossfade: (sec: number) => void;
  onChangeVolume: (vol: number) => void;
  onToggleRecord: () => void;
  onChangeJamMic: (enabled: boolean) => void;
  onProduceJam: () => void;
  onLoadRecordingToDeck: () => void;
  onClearRecording: () => void;
}

function formatTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const DeckControls: React.FC<DeckControlsProps> = ({
  tracks,
  activeTrackIndex,
  isPlaying,
  isLoading,
  signalMode,
  currentTimeSec,
  durationSec,
  bpm,
  crossfadeSec,
  volume,
  isRecording,
  recordingSec,
  lastRecording,
  recordingError,
  jamMic,
  jamBusy,
  showRecordingControls = true,
  onTogglePlay,
  onNextTrack,
  onSelectTrack,
  onSeek,
  onChangeBpm,
  onChangeCrossfade,
  onChangeVolume,
  onToggleRecord,
  onChangeJamMic,
  onProduceJam,
  onLoadRecordingToDeck,
  onClearRecording,
}) => {
  const activeTrack = tracks[activeTrackIndex] ?? null;
  const effectiveDuration = durationSec > 0 ? durationSec : activeTrack?.durationSec ?? 180;

  return (
    <div className="divide-y divide-[#242422]">
      {/* Transport + REC + Scrubber */}
      <section aria-label="Deck-Transport" className="p-4 bg-[#0A0A0A]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold tracking-wider border transition-colors duration-150 cursor-pointer whitespace-nowrap ${
              isPlaying
                ? 'bg-[#E13B22] border-[#E13B22] text-[#F4F4F0] hover:bg-[#c7321b]'
                : 'bg-[#F4F4F0] border-[#F4F4F0] text-[#0A0A0A] hover:bg-[#dcdcda]'
            }`}
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Stop</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" strokeWidth={2} />
                <span>{isLoading ? 'Lädt…' : 'Start'}</span>
              </>
            )}
          </button>

          {showRecordingControls && (
            <button
              type="button"
              onClick={onToggleRecord}
              disabled={jamBusy}
              aria-pressed={isRecording}
              title="Live-Ausgang direkt aus dem Deck aufnehmen (WAV/Audio)"
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold tracking-wider border transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 tabular-nums disabled:opacity-40 disabled:cursor-not-allowed ${
                isRecording
                  ? 'bg-[#E13B22] border-[#F4F4F0] text-[#F4F4F0]'
                  : 'bg-[#111110] border-[#2C2C2A] text-[#F4F4F0] hover:border-[#E13B22] hover:text-[#E13B22]'
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="w-3 h-3 fill-current" strokeWidth={2} />
                  <span>REC {formatTime(recordingSec)}</span>
                </>
              ) : (
                <>
                  <Circle className="w-3 h-3 fill-[#E13B22] text-[#E13B22]" strokeWidth={2} />
                  <span>REC</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onNextTrack}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold tracking-wider border border-[#2C2C2A] bg-[#111110] text-[#F4F4F0] hover:bg-[#F4F4F0] hover:text-[#0A0A0A] transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Next</span>
            <SkipForward className="w-3.5 h-3.5" strokeWidth={2} />
          </button>
        </div>

        {showRecordingControls && (
          <label className="mt-3 flex items-center gap-2 text-xs text-[#A8A8A0] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={jamMic}
              disabled={isRecording || jamBusy}
              onChange={(event) => onChangeJamMic(event.target.checked)}
              className="accent-[#E13B22] cursor-pointer"
            />
            <span>
              JAM MIC · Mikrofon / Audiointerface zusätzlich aufnehmen (nur mit Freigabe)
            </span>
          </label>
        )}

        {showRecordingControls && recordingError && (
          <p
            role="alert"
            className="mt-2.5 px-2.5 py-1.5 text-[11px] border border-[#E13B22] bg-[#140A08] text-[#F4F4F0]"
          >
            {recordingError}
          </p>
        )}

        {showRecordingControls && lastRecording && !isRecording && (
          <div className="mt-2.5 px-3 py-2 border border-[#2C2C2A] bg-[#111110] flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 text-[11px] text-[#A8A8A0] tabular-nums">
              <span className="text-[#D98218] font-semibold">AUFNAHME</span>
              <span className="mx-1.5 text-[#52524E]">·</span>
              <span className="text-[#F4F4F0]">{formatTime(lastRecording.durationSec)}</span>
              <span className="mx-1.5 text-[#52524E]">·</span>
              <span>{formatBytes(lastRecording.sizeBytes)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <a
                href={lastRecording.url}
                download={lastRecording.filename}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border border-[#F4F4F0] bg-[#F4F4F0] text-[#0A0A0A] hover:bg-[#dcdcda] whitespace-nowrap"
              >
                <Download className="w-3 h-3" strokeWidth={2} />
                <span>Master</span>
              </a>
              <button
                type="button"
                disabled={jamBusy}
                onClick={onProduceJam}
                className="px-2.5 py-1 text-[11px] font-semibold border border-[#D98218] bg-[#0A0A0A] text-[#D98218] hover:bg-[#D98218] hover:text-[#0A0A0A] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {jamBusy ? 'WORKING…' : 'PRODUCE / ZIP'}
              </button>
              <button
                type="button"
                disabled={jamBusy}
                onClick={onLoadRecordingToDeck}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-[#2C2C2A] bg-[#0A0A0A] text-[#F4F4F0] hover:border-[#F4F4F0] cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus className="w-3 h-3" strokeWidth={2} />
                <span>Ins Deck</span>
              </button>
              <button
                type="button"
                disabled={jamBusy}
                onClick={onClearRecording}
                aria-label="Aufnahme verwerfen"
                className="p-1 text-[#787872] hover:text-[#E13B22] cursor-pointer disabled:opacity-40"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2} />
              </button>
            </div>
          </div>
        )}

        {/* Scrubber */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs text-[#A8A8A0] mb-1.5">
            <span>
              {formatTime(currentTimeSec)} / {formatTime(effectiveDuration)}
            </span>
            <span
              className={
                signalMode === 'synth-pulse'
                  ? 'text-[#D98218]'
                  : signalMode === 'audio'
                  ? 'text-[#F4F4F0]'
                  : 'text-[#787872]'
              }
            >
              {signalMode === 'synth-pulse'
                ? '30-Ton Sequenzer'
                : signalMode === 'audio'
                ? 'Audio aktiv'
                : 'Loop bereit'}
            </span>
          </div>
          <input
            type="range"
            aria-label="Track-Position"
            min={0}
            max={Math.max(1, Math.floor(effectiveDuration))}
            step={1}
            value={Math.min(Math.floor(effectiveDuration), Math.floor(currentTimeSec))}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="bauhaus-slider"
          />
        </div>

        {/* BPM, Crossfade & Volume */}
        <div className="mt-4 space-y-3.5 pt-3 border-t border-[#1E1E1C]">
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="bpm-slider" className="text-[#A8A8A0] font-medium">
                Tempo (BPM-Regler)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeBpm(Math.max(60, bpm - 2))}
                  className="px-1.5 py-0.5 text-[11px] border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0] cursor-pointer"
                >
                  -2
                </button>
                <span className="text-[#F4F4F0] font-semibold w-16 text-center">
                  {bpm} BPM
                </span>
                <button
                  type="button"
                  onClick={() => onChangeBpm(Math.min(180, bpm + 2))}
                  className="px-1.5 py-0.5 text-[11px] border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0] cursor-pointer"
                >
                  +2
                </button>
              </div>
            </div>
            <input
              id="bpm-slider"
              type="range"
              min={60}
              max={180}
              step={1}
              value={bpm}
              onChange={(e) => onChangeBpm(Number(e.target.value))}
              className="bauhaus-slider"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="crossfade-slider" className="text-[#A8A8A0] font-medium">
                  Crossfade
                </label>
                <span className="text-[#F4F4F0] font-semibold">
                  {crossfadeSec.toFixed(1)} s
                </span>
              </div>
              <input
                id="crossfade-slider"
                type="range"
                min={0}
                max={8}
                step={0.5}
                value={crossfadeSec}
                onChange={(e) => onChangeCrossfade(Number(e.target.value))}
                className="bauhaus-slider"
              />
              <div className="mt-1.5 flex items-center gap-1">
                {[0, 2, 4, 8].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChangeCrossfade(preset)}
                    className={`px-1.5 py-0.5 text-xs border transition-colors cursor-pointer ${
                      crossfadeSec === preset
                        ? 'border-[#F4F4F0] bg-[#F4F4F0] text-[#0A0A0A]'
                        : 'border-[#2C2C2A] bg-[#111110] text-[#787872] hover:text-[#F4F4F0]'
                    }`}
                  >
                    {preset}s
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="volume-slider" className="text-[#A8A8A0] font-medium">
                  Pegel
                </label>
                <span className="text-[#F4F4F0] font-semibold">
                  {Math.round(volume * 100)} %
                </span>
              </div>
              <input
                id="volume-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => onChangeVolume(Number(e.target.value))}
                className="bauhaus-slider"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Channel Track Queue */}
      <section aria-label="Kanal-Rotation" className="bg-[#0A0A0A]">
        <div className="flex items-center justify-between px-4 py-2 border-b border-[#242422] bg-[#111110]">
          <h2 className="text-xs font-semibold tracking-wider text-[#A8A8A0]">
            Rotation im Kanal
          </h2>
          <span className="text-xs text-[#787872]">Endlos-Loop</span>
        </div>

        <div className="max-h-44 overflow-y-auto divide-y divide-[#1C1C1A]">
          {tracks.map((track, idx) => {
            const isCurrent = idx === activeTrackIndex;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => onSelectTrack(idx)}
                className={`w-full text-left px-4 py-2 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-[#191917] text-[#F4F4F0]'
                    : 'bg-[#0A0A0A] text-[#A8A8A0] hover:bg-[#141412] hover:text-[#F4F4F0]'
                }`}
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <span
                    className={`text-xs w-4 shrink-0 ${
                      isCurrent ? 'text-[#E13B22] font-semibold' : 'text-[#52524E]'
                    }`}
                  >
                    {isCurrent ? '▶' : String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="text-xs font-medium truncate">
                    {track.title}
                  </span>
                </div>
                <div className="shrink-0 flex items-center gap-2 text-xs text-[#787872]">
                  {track.isUploaded && <span className="text-[#F4F4F0]">LOKAL</span>}
                  <span>{track.bpm} BPM</span>
                  <span>{formatTime(track.durationSec)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
