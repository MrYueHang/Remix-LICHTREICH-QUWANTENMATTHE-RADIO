import React from 'react';
import {
  Circle,
  Download,
  Headphones,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Sliders,
  Sparkles,
  Square,
  Zap,
} from 'lucide-react';
import type {
  AutoTransitionSnapshot,
  CrossfaderCurve,
  DeckEqState,
  DeckId,
  DeckSnapshot,
  PulseProfile,
  RadioTrack,
  TransitionBars,
  TransitionStyle,
} from '../types/radio';
import { computeBipolarFilterParams, eqNormalizedToDb } from '../utils/djTransitions';
import type { RecordedTakeInfo } from './DeckControls';

export interface CatalogTrackOption {
  channelId: string;
  channelLabel: string;
  profile: PulseProfile;
  fallbackSequence?: (number | null)[];
  track: RadioTrack;
}

interface DualDeckConsoleProps {
  decks: Record<DeckId, DeckSnapshot>;
  focusedDeckId: DeckId;
  crossfader: number;
  crossfaderCurve: CrossfaderCurve;
  autoTransition: AutoTransitionSnapshot | null;
  volume: number;
  catalogOptions: CatalogTrackOption[];
  isRecording: boolean;
  recordingSec: number;
  jamMic: boolean;
  jamBusy: boolean;
  lastRecording: RecordedTakeInfo | null;
  recordingError: string | null;
  expertOpen: boolean;
  onFocusDeck: (deckId: DeckId) => void;
  onLoadTrack: (deckId: DeckId, option: CatalogTrackOption) => void;
  onTogglePlay: (deckId: DeckId) => void;
  onSeekDeck: (deckId: DeckId, sec: number) => void;
  onSetCuePoint: (deckId: DeckId) => void;
  onCueHold: (deckId: DeckId, active: boolean) => void;
  onTogglePfl: (deckId: DeckId) => void;
  onSyncDeck: (deckId: DeckId) => void;
  onChangeDeckBpm: (deckId: DeckId, bpm: number) => void;
  onChangeDeckVolume: (deckId: DeckId, volume: number) => void;
  onChangeDeckEq: (deckId: DeckId, patch: Partial<DeckEqState>) => void;
  onChangeCrossfader: (value: number) => void;
  onChangeCrossfaderCurve: (curve: CrossfaderCurve) => void;
  onStartAutoTransition: (fromDeck: DeckId, style: TransitionStyle, bars: TransitionBars) => void;
  onCancelAutoTransition: () => void;
  onChangeVolume: (vol: number) => void;
  onToggleRecord: () => void;
  onChangeJamMic: (enabled: boolean) => void;
  onProduceJam: () => void;
  onToggleExpert: () => void;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function formatDbLabel(val: number): string {
  const db = eqNormalizedToDb(val);
  if (db <= -25) return 'KILL';
  if (Math.abs(db) < 0.4) return '0dB';
  return `${db > 0 ? '+' : ''}${Math.round(db)}dB`;
}

function formatFilterLabel(val: number): string {
  const fp = computeBipolarFilterParams(val);
  if (fp.mode === 'bypass') return 'OFF';
  const hz = fp.frequency >= 1000 ? `${(fp.frequency / 1000).toFixed(1)}k` : `${Math.round(fp.frequency)}`;
  return `${fp.mode === 'lowpass' ? 'LP' : 'HP'} ${hz}`;
}

export const DualDeckConsole: React.FC<DualDeckConsoleProps> = ({
  decks,
  focusedDeckId,
  crossfader,
  crossfaderCurve,
  autoTransition,
  volume,
  catalogOptions,
  isRecording,
  recordingSec,
  jamMic,
  jamBusy,
  lastRecording,
  recordingError,
  expertOpen,
  onFocusDeck,
  onLoadTrack,
  onTogglePlay,
  onSeekDeck,
  onSetCuePoint,
  onCueHold,
  onTogglePfl,
  onSyncDeck,
  onChangeDeckBpm,
  onChangeDeckVolume,
  onChangeDeckEq,
  onChangeCrossfader,
  onChangeCrossfaderCurve,
  onStartAutoTransition,
  onCancelAutoTransition,
  onChangeVolume,
  onToggleRecord,
  onChangeJamMic,
  onProduceJam,
  onToggleExpert,
}) => {
  const [transitionStyle, setTransitionStyle] = React.useState<TransitionStyle>('bass-swap');
  const [transitionBars, setTransitionBars] = React.useState<TransitionBars>(4);

  const renderDeckPanel = (deckId: DeckId) => {
    const deck = decks[deckId];
    const isFocused = focusedDeckId === deckId;
    const isAccentA = deckId === 'A';
    const accentBorder = isFocused
      ? isAccentA
        ? 'border-[#E13B22]'
        : 'border-[#D98218]'
      : 'border-[#242422]';

    return (
      <section
        aria-label={`Deck ${deckId}`}
        onClick={() => onFocusDeck(deckId)}
        className={`lg:col-span-4 bg-[#0A0A0A] flex flex-col divide-y divide-[#242422] border-b lg:border-b-0 ${accentBorder}`}
      >
        {/* Deck Header + Beat Grid + PFL */}
        <div className="px-4 py-2.5 bg-[#111110] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className={`px-2 py-0.5 text-xs font-bold border ${
                isFocused
                  ? isAccentA
                    ? 'bg-[#E13B22] border-[#E13B22] text-[#F4F4F0]'
                    : 'bg-[#D98218] border-[#D98218] text-[#0A0A0A]'
                  : 'bg-[#0A0A0A] border-[#2C2C2A] text-[#A8A8A0]'
              }`}
            >
              DECK {deckId}
            </span>

            {/* 4-Beat Musical Grid */}
            <div className="flex items-center gap-1" aria-label={`Deck ${deckId} Takt`}>
              {([1, 2, 3, 4] as const).map((beat) => {
                const isLit = deck.isPlaying && deck.barBeat === beat;
                return (
                  <span
                    key={beat}
                    className={`w-2.5 h-2.5 border transition-colors duration-75 ${
                      isLit
                        ? beat === 1
                          ? 'bg-[#E13B22] border-[#F4F4F0]'
                          : 'bg-[#D98218] border-[#D98218]'
                        : 'bg-[#0A0A0A] border-[#2C2C2A]'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePfl(deckId);
              }}
              aria-pressed={deck.pflEnabled}
              title="PFL Vorhören (Pre-Fader Cue Monitor)"
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                deck.pflEnabled
                  ? 'bg-[#F4F4F0] border-[#F4F4F0] text-[#0A0A0A]'
                  : 'bg-[#0A0A0A] border-[#2C2C2A] text-[#A8A8A0] hover:text-[#F4F4F0]'
              }`}
            >
              <Headphones className="w-3 h-3" strokeWidth={2} />
              <span>PFL</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSyncDeck(deckId);
              }}
              title={`BPM & Phase auf Deck ${deckId === 'A' ? 'B' : 'A'} synchronisieren`}
              className="px-2 py-1 text-[11px] font-semibold border border-[#2C2C2A] bg-[#0A0A0A] text-[#D98218] hover:border-[#D98218] transition-colors cursor-pointer whitespace-nowrap"
            >
              SYNC
            </button>
          </div>
        </div>

        {/* Track Selector + Cover + Time Scrub */}
        <div className="p-4 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 border border-[#2C2C2A] bg-[#141412] shrink-0 overflow-hidden flex items-center justify-center">
              {deck.cover ? (
                <img
                  src={deck.cover}
                  alt={deck.trackTitle}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Radio className="w-5 h-5 text-[#52524E]" strokeWidth={1.5} />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#F4F4F0] truncate">
                {deck.trackTitle}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#787872] truncate">
                <span>{deck.mode === 'audio' ? 'AUDIO' : '30-TON'}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{deck.trackArtist}</span>
              </div>
            </div>
          </div>

          <select
            aria-label={`Track für Deck ${deckId} wählen`}
            value={deck.trackId ?? ''}
            onChange={(e) => {
              const chosen = catalogOptions.find((opt) => opt.track.id === e.target.value);
              if (chosen) onLoadTrack(deckId, chosen);
            }}
            className="w-full px-2.5 py-1.5 text-xs bg-[#111110] border border-[#2C2C2A] text-[#F4F4F0] focus:outline-none focus:border-[#F4F4F0] cursor-pointer"
          >
            <option value="" disabled>
              Track auf Deck {deckId} laden…
            </option>
            {catalogOptions.map((opt) => (
              <option key={opt.track.id} value={opt.track.id}>
                [{opt.channelLabel}] {opt.track.title} ({opt.track.bpm} BPM)
              </option>
            ))}
          </select>

          {/* Scrub & Cue Readout */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-[#A8A8A0] mb-1 tabular-nums">
              <span>
                {formatClock(deck.currentTimeSec)} / {formatClock(deck.durationSec)}
              </span>
              <span className="text-[#D98218]">
                CUE {formatClock(deck.cuePointSec)}
              </span>
            </div>
            <input
              type="range"
              aria-label={`Deck ${deckId} Position`}
              min={0}
              max={Math.max(1, Math.floor(deck.durationSec))}
              step={1}
              value={Math.min(Math.floor(deck.durationSec), Math.floor(deck.currentTimeSec))}
              onChange={(e) => onSeekDeck(deckId, Number(e.target.value))}
              className="bauhaus-slider"
            />
          </div>

          {/* Primary DJ Transport: PLAY / CUE / SET CUE */}
          <div className="grid grid-cols-12 gap-2">
            <button
              type="button"
              onClick={() => onTogglePlay(deckId)}
              className={`col-span-6 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                deck.isPlaying
                  ? 'bg-[#E13B22] border-[#E13B22] text-[#F4F4F0]'
                  : 'bg-[#F4F4F0] border-[#F4F4F0] text-[#0A0A0A] hover:bg-[#dcdcda]'
              }`}
            >
              {deck.isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5" strokeWidth={2} />
                  <span>PAUSE</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" strokeWidth={2} />
                  <span>{deck.isLoading ? 'LÄDT…' : 'PLAY'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onMouseDown={() => onCueHold(deckId, true)}
              onMouseUp={() => onCueHold(deckId, false)}
              onMouseLeave={() => {
                if (deck.isPlaying) onCueHold(deckId, false);
              }}
              onTouchStart={(e) => {
                e.preventDefault();
                onCueHold(deckId, true);
              }}
              onTouchEnd={() => onCueHold(deckId, false)}
              title="Gedrückt halten: ab Cue-Punkt vorhören · Loslassen: zurück zum Cue"
              className="col-span-3 px-2 py-2.5 text-xs font-semibold border border-[#D98218] bg-[#111110] text-[#D98218] hover:bg-[#D98218] hover:text-[#0A0A0A] transition-colors cursor-pointer whitespace-nowrap"
            >
              CUE
            </button>

            <button
              type="button"
              onClick={() => onSetCuePoint(deckId)}
              title="Aktuelle Position als Cue-Marker speichern"
              className="col-span-3 px-2 py-2.5 text-[11px] font-medium border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:border-[#F4F4F0] hover:text-[#F4F4F0] transition-colors cursor-pointer whitespace-nowrap"
            >
              SET
            </button>
          </div>
        </div>

        {/* BPM Pitch + Channel Fader */}
        <div className="p-4 space-y-3 bg-[#0D0D0C]">
          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-[#A8A8A0]">TEMPO</span>
              <div className="flex items-center gap-1 tabular-nums">
                <button
                  type="button"
                  onClick={() => onChangeDeckBpm(deckId, Math.max(60, deck.bpm - 1))}
                  className="px-1.5 py-0.5 border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0] cursor-pointer"
                >
                  -1
                </button>
                <span className="w-16 text-center font-semibold text-[#F4F4F0]">
                  {deck.bpm.toFixed(0)} BPM
                </span>
                <button
                  type="button"
                  onClick={() => onChangeDeckBpm(deckId, Math.min(180, deck.bpm + 1))}
                  className="px-1.5 py-0.5 border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0] cursor-pointer"
                >
                  +1
                </button>
              </div>
            </div>
            <input
              type="range"
              aria-label={`Deck ${deckId} BPM`}
              min={60}
              max={180}
              step={1}
              value={deck.bpm}
              onChange={(e) => onChangeDeckBpm(deckId, Number(e.target.value))}
              className="bauhaus-slider"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] mb-1 tabular-nums">
              <span className="text-[#A8A8A0]">DECK {deckId} FADER</span>
              <span className="text-[#F4F4F0] font-semibold">
                {Math.round(deck.volume * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label={`Deck ${deckId} Kanalfader`}
              min={0}
              max={1}
              step={0.02}
              value={deck.volume}
              onChange={(e) => onChangeDeckVolume(deckId, Number(e.target.value))}
              className="bauhaus-slider"
            />
          </div>
        </div>

        {/* Mixxx 3-Band EQ + Bipolar Filter (Click Label = Kill / Reset) */}
        <div className="p-4 space-y-2.5 bg-[#0A0A0A]">
          <div className="flex items-center justify-between text-[11px] text-[#787872]">
            <span className="font-semibold text-[#A8A8A0]">3-BAND EQ & FILTER</span>
            <button
              type="button"
              onClick={() =>
                onChangeDeckEq(deckId, { low: 0.5, mid: 0.5, high: 0.5, filter: 0.5 })
              }
              className="inline-flex items-center gap-1 text-[10px] text-[#787872] hover:text-[#F4F4F0] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
              <span>EQ Reset</span>
            </button>
          </div>

          {(
            [
              { key: 'high', label: 'HIGH' },
              { key: 'mid', label: 'MID' },
              { key: 'low', label: 'LOW' },
            ] as const
          ).map(({ key, label }) => {
            const val = deck.eq[key];
            const isKilled = val <= 0.02;
            return (
              <div key={key} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => onChangeDeckEq(deckId, { [key]: isKilled ? 0.5 : 0 })}
                  title={`${label} Kill / 0dB umschalten`}
                  className={`col-span-3 py-0.5 text-left px-1.5 border cursor-pointer font-semibold ${
                    isKilled
                      ? 'bg-[#E13B22] border-[#E13B22] text-[#F4F4F0]'
                      : 'bg-[#111110] border-[#242422] text-[#A8A8A0] hover:text-[#F4F4F0]'
                  }`}
                >
                  {label}
                </button>
                <div className="col-span-6">
                  <input
                    type="range"
                    aria-label={`Deck ${deckId} ${label} EQ`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={val}
                    onChange={(e) => onChangeDeckEq(deckId, { [key]: Number(e.target.value) })}
                    className="bauhaus-slider"
                  />
                </div>
                <span className="col-span-3 text-right tabular-nums text-[#F4F4F0]">
                  {formatDbLabel(val)}
                </span>
              </div>
            );
          })}

          <div className="grid grid-cols-12 items-center gap-2 text-[11px] pt-1 border-t border-[#1A1A18]">
            <button
              type="button"
              onClick={() => onChangeDeckEq(deckId, { filter: 0.5 })}
              title="Filter auf Mitte (Bypass) zurücksetzen"
              className={`col-span-3 py-0.5 text-left px-1.5 border cursor-pointer font-semibold ${
                Math.abs(deck.eq.filter - 0.5) > 0.04
                  ? 'bg-[#D98218] border-[#D98218] text-[#0A0A0A]'
                  : 'bg-[#111110] border-[#242422] text-[#A8A8A0] hover:text-[#F4F4F0]'
              }`}
            >
              FILTER
            </button>
            <div className="col-span-6">
              <input
                type="range"
                aria-label={`Deck ${deckId} Filter`}
                min={0}
                max={1}
                step={0.02}
                value={deck.eq.filter}
                onChange={(e) => onChangeDeckEq(deckId, { filter: Number(e.target.value) })}
                className="bauhaus-slider"
              />
            </div>
            <span className="col-span-3 text-right tabular-nums text-[#D98218]">
              {formatFilterLabel(deck.eq.filter)}
            </span>
          </div>
        </div>
      </section>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x divide-[#242422]">
      {renderDeckPanel('A')}

      {/* Center Mixer: Crossfader, DJ.Studio Auto-Transitions, Quick REC, Expert Switch */}
      <section
        aria-label="Zentralmixer und Übergänge"
        className="lg:col-span-4 bg-[#0D0D0C] flex flex-col divide-y divide-[#242422] border-b lg:border-b-0"
      >
        <div className="px-4 py-2.5 bg-[#111110] flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold tracking-wider text-[#F4F4F0]">
            MIXER · ÜBERGÄNGE
          </h2>
          <span className="text-[11px] text-[#787872] tabular-nums">
            {decks.A.bpm} ↔ {decks.B.bpm} BPM
          </span>
        </div>

        {/* Crossfader Block */}
        <div className="p-4 space-y-3 bg-[#0A0A0A]">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#E13B22]">DECK A</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeCrossfaderCurve('smooth')}
                className={`px-2 py-0.5 text-[10px] font-semibold border cursor-pointer ${
                  crossfaderCurve === 'smooth'
                    ? 'bg-[#F4F4F0] border-[#F4F4F0] text-[#0A0A0A]'
                    : 'bg-[#111110] border-[#2C2C2A] text-[#787872] hover:text-[#F4F4F0]'
                }`}
              >
                SMOOTH
              </button>
              <button
                type="button"
                onClick={() => onChangeCrossfaderCurve('cut')}
                className={`px-2 py-0.5 text-[10px] font-semibold border cursor-pointer ${
                  crossfaderCurve === 'cut'
                    ? 'bg-[#F4F4F0] border-[#F4F4F0] text-[#0A0A0A]'
                    : 'bg-[#111110] border-[#2C2C2A] text-[#787872] hover:text-[#F4F4F0]'
                }`}
              >
                CUT
              </button>
            </div>
            <span className="font-semibold text-[#D98218]">DECK B</span>
          </div>

          <input
            type="range"
            aria-label="Crossfader Deck A zu Deck B"
            min={0}
            max={1}
            step={0.01}
            value={crossfader}
            onChange={(e) => onChangeCrossfader(Number(e.target.value))}
            className="bauhaus-slider"
          />

          <div className="grid grid-cols-3 gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => onChangeCrossfader(0)}
              className={`py-1 border font-semibold cursor-pointer ${
                crossfader <= 0.05
                  ? 'bg-[#E13B22] border-[#E13B22] text-[#F4F4F0]'
                  : 'bg-[#111110] border-[#2C2C2A] text-[#A8A8A0] hover:text-[#F4F4F0]'
              }`}
            >
              100% A
            </button>
            <button
              type="button"
              onClick={() => onChangeCrossfader(0.5)}
              className={`py-1 border font-semibold cursor-pointer ${
                Math.abs(crossfader - 0.5) <= 0.05
                  ? 'bg-[#F4F4F0] border-[#F4F4F0] text-[#0A0A0A]'
                  : 'bg-[#111110] border-[#2C2C2A] text-[#A8A8A0] hover:text-[#F4F4F0]'
              }`}
            >
              50 / 50
            </button>
            <button
              type="button"
              onClick={() => onChangeCrossfader(1)}
              className={`py-1 border font-semibold cursor-pointer ${
                crossfader >= 0.95
                  ? 'bg-[#D98218] border-[#D98218] text-[#0A0A0A]'
                  : 'bg-[#111110] border-[#2C2C2A] text-[#A8A8A0] hover:text-[#F4F4F0]'
              }`}
            >
              100% B
            </button>
          </div>
        </div>

        {/* DJ.Studio Beat-Synced Auto-Transitions */}
        <div className="p-4 space-y-3 bg-[#0D0D0C]">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#F4F4F0] inline-flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-[#D98218]" strokeWidth={2} />
              <span>TAKT-ÜBERGANG (AUTO-MIX)</span>
            </span>
          </div>

          {/* Style Picker */}
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'blend', label: 'BLEND' },
                { id: 'bass-swap', label: 'BASS-SWAP' },
                { id: 'filter-drop', label: 'FILTER-DROP' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTransitionStyle(item.id)}
                className={`py-1.5 text-[10px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  transitionStyle === item.id
                    ? 'bg-[#D98218] border-[#D98218] text-[#0A0A0A]'
                    : 'bg-[#111110] border-[#2C2C2A] text-[#A8A8A0] hover:text-[#F4F4F0]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Bars Picker */}
          <div className="grid grid-cols-3 gap-1">
            {([2, 4, 8] as const).map((bars) => (
              <button
                key={bars}
                type="button"
                onClick={() => setTransitionBars(bars)}
                className={`py-1 text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  transitionBars === bars
                    ? 'bg-[#F4F4F0] border-[#F4F4F0] text-[#0A0A0A] font-semibold'
                    : 'bg-[#111110] border-[#2C2C2A] text-[#A8A8A0] hover:text-[#F4F4F0]'
                }`}
              >
                {bars} TAKTE ({bars * 4}B)
              </button>
            ))}
          </div>

          {/* Auto Transition Trigger / Progress */}
          {autoTransition?.active ? (
            <div className="p-2.5 border border-[#E13B22] bg-[#140A08] space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#F4F4F0] tabular-nums">
                <span>
                  {autoTransition.fromDeck} → {autoTransition.toDeck} ·{' '}
                  {autoTransition.style.toUpperCase()}
                </span>
                <span className="text-[#D98218]">
                  {autoTransition.remainingBeats} BEATS
                </span>
              </div>
              <div className="h-1.5 bg-[#242422] w-full overflow-hidden">
                <div
                  className="h-full bg-[#E13B22] transition-all duration-75"
                  style={{ width: `${Math.round(autoTransition.progress * 100)}%` }}
                />
              </div>
              <button
                type="button"
                onClick={onCancelAutoTransition}
                className="w-full py-1 text-[11px] font-semibold border border-[#E13B22] text-[#E13B22] hover:bg-[#E13B22] hover:text-[#F4F4F0] cursor-pointer"
              >
                ÜBERGANG STOPPEN
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onStartAutoTransition('A', transitionStyle, transitionBars)}
                className="py-2 px-2 text-xs font-semibold border border-[#E13B22] bg-[#111110] text-[#F4F4F0] hover:bg-[#E13B22] transition-colors cursor-pointer whitespace-nowrap"
              >
                AUTO A → B
              </button>
              <button
                type="button"
                onClick={() => onStartAutoTransition('B', transitionStyle, transitionBars)}
                className="py-2 px-2 text-xs font-semibold border border-[#D98218] bg-[#111110] text-[#F4F4F0] hover:bg-[#D98218] hover:text-[#0A0A0A] transition-colors cursor-pointer whitespace-nowrap"
              >
                AUTO B → A
              </button>
            </div>
          )}
        </div>

        {/* Master Pegel + Live REC + Expert Drawer Link */}
        <div className="p-4 space-y-3 bg-[#0A0A0A] mt-auto">
          <div>
            <div className="flex items-center justify-between text-[11px] mb-1 tabular-nums">
              <span className="text-[#A8A8A0]">MASTER-PEGEL</span>
              <span className="text-[#F4F4F0] font-semibold">
                {Math.round(volume * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Master Ausgangspegel"
              min={0}
              max={1}
              step={0.02}
              value={volume}
              onChange={(e) => onChangeVolume(Number(e.target.value))}
              className="bauhaus-slider"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={jamBusy}
              onClick={onToggleRecord}
              aria-pressed={isRecording}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap tabular-nums disabled:opacity-40 ${
                isRecording
                  ? 'bg-[#E13B22] border-[#F4F4F0] text-[#F4F4F0]'
                  : 'bg-[#111110] border-[#2C2C2A] text-[#F4F4F0] hover:border-[#E13B22]'
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="w-3 h-3 fill-current" strokeWidth={2} />
                  <span>REC {formatClock(recordingSec)}</span>
                </>
              ) : (
                <>
                  <Circle className="w-3 h-3 fill-[#E13B22] text-[#E13B22]" strokeWidth={2} />
                  <span>JAM REC</span>
                </>
              )}
            </button>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-2 text-[11px] border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={jamMic}
                disabled={isRecording || jamBusy}
                onChange={(e) => onChangeJamMic(e.target.checked)}
                className="accent-[#E13B22]"
              />
              <span>MIC</span>
            </label>
          </div>

          {recordingError && (
            <p role="alert" className="text-[11px] text-[#E13B22]">
              {recordingError}
            </p>
          )}

          {lastRecording && !isRecording && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border border-[#2C2C2A] bg-[#111110] text-[11px]">
              <span className="text-[#D98218] font-semibold tabular-nums">
                TAKE {formatClock(lastRecording.durationSec)}
              </span>
              <div className="flex items-center gap-1.5">
                <a
                  href={lastRecording.url}
                  download={lastRecording.filename}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#F4F4F0] text-[#0A0A0A] font-semibold"
                >
                  <Download className="w-3 h-3" strokeWidth={2} />
                  <span>WAV</span>
                </a>
                <button
                  type="button"
                  disabled={jamBusy}
                  onClick={onProduceJam}
                  className="px-2 py-0.5 border border-[#D98218] text-[#D98218] font-semibold hover:bg-[#D98218] hover:text-[#0A0A0A] cursor-pointer"
                >
                  ZIP
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleExpert}
            aria-expanded={expertOpen}
            className={`w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              expertOpen
                ? 'bg-[#D98218] border-[#D98218] text-[#0A0A0A]'
                : 'bg-[#111110] border-[#2C2C2A] text-[#A8A8A0] hover:border-[#F4F4F0] hover:text-[#F4F4F0]'
            }`}
          >
            {expertOpen ? (
              <Sliders className="w-3.5 h-3.5" strokeWidth={2} />
            ) : (
              <Sparkles className="w-3.5 h-3.5" strokeWidth={2} />
            )}
            <span>
              {expertOpen
                ? `EXPERTENEBENE AUSBLENDEN (DECK ${focusedDeckId})`
                : `EXPERTENEBENE · 4-SPUR & 30-TON (DECK ${focusedDeckId})`}
            </span>
          </button>
        </div>
      </section>

      {renderDeckPanel('B')}
    </div>
  );
};
