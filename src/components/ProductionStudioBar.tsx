import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Disc3,
  Download,
  Film,
  Package,
  Radio,
  Sliders,
  Upload,
  X,
} from 'lucide-react';
import type {
  GrooveStyle,
  RadioChannel,
  RadioTrack,
  SpurMixerState,
  UniversalRadioItem,
} from '../types/radio';
import type { RecordedTakeInfo } from './DeckControls';

export interface RenderedVideoInfo {
  url: string;
  filename: string;
  durationSec: number;
  sizeBytes: number;
}

export interface MixSessionPayload {
  schema: 'herrquenstla.mix-session/1';
  exportedAt: string;
  workId: string;
  title: string;
  channelId: string;
  bpm: number;
  grooveStyle: GrooveStyle;
  intensity: 1 | 2 | 3 | 4;
  drive: number;
  fullSpectrum: boolean;
  laneMixer: SpurMixerState;
  toneSequence: (number | null)[];
  universalItemId?: string;
}

interface ProductionStudioBarProps {
  workTitle: string;
  onChangeWorkTitle: (title: string) => void;
  activeWorkId: string;
  activeChannel: RadioChannel;
  activeTrack: RadioTrack | null;
  activeItem: UniversalRadioItem | null;
  bpm: number;
  grooveStyle: GrooveStyle;
  resolvedGroove: Exclude<GrooveStyle, 'auto'>;
  intensity: 1 | 2 | 3 | 4;
  drive: number;
  fullSpectrum: boolean;
  laneMixer: SpurMixerState;
  activeSequence: (number | null)[];
  lastRecording: RecordedTakeInfo | null;
  jamBusy: boolean;
  videoProgress: { elapsedSec: number; totalSec: number } | null;
  renderedVideo: RenderedVideoInfo | null;
  studioError: string | null;
  onSendToRadio: () => void;
  onProduceTrackZip: () => void;
  onExportMixBundle: () => void;
  onImportMixSession: (session: MixSessionPayload) => void;
  onRenderVideo: () => void;
  onCancelVideo: () => void;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ProductionStudioBar: React.FC<ProductionStudioBarProps> = ({
  workTitle,
  onChangeWorkTitle,
  activeWorkId,
  activeChannel,
  activeTrack,
  activeItem,
  bpm,
  grooveStyle,
  resolvedGroove,
  intensity,
  drive,
  fullSpectrum,
  laneMixer,
  activeSequence,
  lastRecording,
  jamBusy,
  videoProgress,
  renderedVideo,
  studioError,
  onSendToRadio,
  onProduceTrackZip,
  onExportMixBundle,
  onImportMixSession,
  onRenderVideo,
  onCancelVideo,
}) => {
  const [copiedChannel, setCopiedChannel] = useState<string | null>(null);
  const [mixImportError, setMixImportError] = useState<string | null>(null);
  const mixFileInputRef = useRef<HTMLInputElement | null>(null);

  const grooveDisplay =
    grooveStyle === 'auto' ? `AUTO (${resolvedGroove.toUpperCase()})` : grooveStyle.toUpperCase();

  const coverUrl = activeTrack?.cover || activeChannel.defaultCover;
  const styleTags = activeItem?.soundSpec.styleTags ?? [
    resolvedGroove,
    fullSpectrum ? 'vollspektrum' : 'dry-cut',
    `${bpm} bpm`,
  ];

  const copyPayload = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedChannel(key);
      window.setTimeout(() => setCopiedChannel(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const buildTwitchOverlayJson = () =>
    JSON.stringify(
      {
        studio: 'HerrQünstla',
        workId: activeWorkId,
        title: workTitle,
        channel: `${activeChannel.band} ${activeChannel.frequency} ${activeChannel.name}`,
        bpm,
        groove: grooveDisplay,
        cue: activeItem?.lyricsPack.cues[0] ?? activeTrack?.cue ?? activeChannel.stationCue,
        status: 'local-overlay-ready',
      },
      null,
      2
    );

  const buildSoundCloudMeta = () =>
    [
      `Titel: ${workTitle}`,
      `Werk-ID: ${activeWorkId}`,
      `Tempo / Groove: ${bpm} BPM · ${grooveDisplay}`,
      `Tags: ${styleTags.join(', ')}`,
      '',
      activeItem?.source.extractedEssence || activeTrack?.cue || activeChannel.stationCue,
      ...(activeItem?.lyricsPack.generatorPrompt
        ? ['', `Prompt: ${activeItem.lyricsPack.generatorPrompt}`]
        : []),
    ].join('\n');

  const buildYouTubeMeta = () =>
    [
      `${workTitle} [${bpm} BPM · ${grooveDisplay}]`,
      '',
      `Werk-ID: ${activeWorkId}`,
      `Kanal: ${activeChannel.band} ${activeChannel.frequency} ${activeChannel.name}`,
      `Sequenz: ${activeSequence.length} Steps (${fullSpectrum ? 'Vollspektrum 32Hz–16kHz' : 'Dry Cut'})`,
      '',
      ...(activeItem?.lyricsPack.structuredLyrics
        ? ['Lyrics:', activeItem.lyricsPack.structuredLyrics, '']
        : []),
      `Tags: ${styleTags.join(', ')}`,
    ].join('\n');

  const buildSocialPostDraft = () =>
    [
      `[HerrQünstla] ${workTitle}`,
      `${bpm} BPM · ${grooveDisplay} · Werk-ID ${activeWorkId.slice(0, 18)}`,
      activeItem?.lyricsPack.cues[0] || activeTrack?.cue || activeChannel.stationCue,
      `#${resolvedGroove} #herrquenstla #${bpm}bpm`,
    ].join('\n');

  const handleMixFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setMixImportError(null);
    try {
      const parsed = JSON.parse(await file.text()) as Partial<MixSessionPayload>;
      if (
        parsed.schema !== 'herrquenstla.mix-session/1' ||
        typeof parsed.bpm !== 'number' ||
        !Array.isArray(parsed.toneSequence) ||
        !parsed.laneMixer
      ) {
        throw new Error('Ungültige Mix-Session-JSON (Schema herrquenstla.mix-session/1 erwartet).');
      }
      onImportMixSession(parsed as MixSessionPayload);
    } catch (err) {
      setMixImportError(
        err instanceof Error ? err.message : 'Mix-Session konnte nicht geladen werden.'
      );
    }
  };

  return (
    <section
      aria-label="HerrQünstla Produktions-Hub"
      className="border-t border-[#242422] bg-[#0A0A0A] flex flex-col"
    >
      {/* Studio Bar Header */}
      <div className="px-4 py-2.5 border-b border-[#242422] bg-[#111110] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 bg-[#E13B22] inline-block shrink-0" />
          <h2 className="text-xs font-semibold tracking-wider text-[#F4F4F0]">
            HerrQünstla Produktions-Hub
          </h2>
          <span className="hidden sm:inline text-[11px] text-[#787872]">
            ANY INPUT → JAM → REC → A TRACK → PRODUCE → RADIO / SOCIAL
          </span>
        </div>
        <span className="text-[11px] text-[#A8A8A0] tabular-nums">
          WERK-ID: <span className="text-[#F4F4F0] font-semibold">{activeWorkId}</span>
        </span>
      </div>

      {/* Work Identity + 4 Outputs + Honest Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#242422]">
        {/* Column 1: Active Work Context */}
        <div className="lg:col-span-4 p-4 space-y-3 bg-[#0A0A0A]">
          <div className="flex items-start gap-3">
            <img
              src={coverUrl}
              alt={workTitle}
              className="w-14 h-14 object-cover border border-[#2C2C2A] bg-[#111110] shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <label
                htmlFor="hq-work-title"
                className="block text-[11px] font-semibold tracking-wider text-[#787872]"
              >
                Aktives Werk (verknüpft mit Audio, Cover & Matrix)
              </label>
              <input
                id="hq-work-title"
                type="text"
                value={workTitle}
                onChange={(e) => onChangeWorkTitle(e.target.value)}
                placeholder="Titel des Werks…"
                className="w-full px-2.5 py-1.5 text-xs bg-[#111110] border border-[#2C2C2A] text-[#F4F4F0] focus:outline-none focus:border-[#F4F4F0]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
            <div className="p-2 border border-[#1E1E1C] bg-[#0D0D0C]">
              <span className="block text-[#787872]">SOUND / SPEKTRUM</span>
              <span className="text-[#F4F4F0] font-semibold tabular-nums">
                {bpm} BPM · {grooveDisplay}
              </span>
            </div>
            <div className="p-2 border border-[#1E1E1C] bg-[#0D0D0C]">
              <span className="block text-[#787872]">MIXER / STEPS</span>
              <span className="text-[#F4F4F0] font-semibold tabular-nums">
                L{intensity} · D{Math.round(drive * 100)}% · {activeSequence.length}S
              </span>
            </div>
            <div className="p-2 border border-[#1E1E1C] bg-[#0D0D0C]">
              <span className="block text-[#787872]">MASTER-AUFNAHME</span>
              <span
                className={`font-semibold tabular-nums ${
                  lastRecording ? 'text-[#D98218]' : 'text-[#787872]'
                }`}
              >
                {lastRecording
                  ? `${formatClock(lastRecording.durationSec)} (${formatBytes(lastRecording.sizeBytes)})`
                  : 'Kein Take aufgenommen'}
              </span>
            </div>
            <div className="p-2 border border-[#1E1E1C] bg-[#0D0D0C]">
              <span className="block text-[#787872]">LYRICS / PROMPT</span>
              <span className="text-[#F4F4F0] font-semibold truncate block">
                {activeItem
                  ? `${activeItem.lyricsPack.mode.toUpperCase()} (${activeItem.lyricsPack.cues.length} Cues)`
                  : 'Kanal-Cue aktiv'}
              </span>
            </div>
          </div>

          <div className="text-[11px] text-[#787872] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>4 Spuren:</span>
            <span>CORE {Math.round(laneMixer.core.level * 100)}%</span>
            <span>·</span>
            <span>GRID {Math.round(laneMixer.grid.level * 100)}%</span>
            <span>·</span>
            <span>SHEAR {Math.round(laneMixer.shear.level * 100)}%</span>
            <span>·</span>
            <span>PULSE {Math.round(laneMixer.pulse.level * 100)}%</span>
          </div>
        </div>

        {/* Column 2: 4 Output Formats (RADIO, A TRACK, A MIX, A VIDEO) */}
        <div className="lg:col-span-4 p-4 space-y-3 bg-[#0A0A0A]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold tracking-wider text-[#A8A8A0]">
              Ausgaben desselben Werks
            </h3>
            <span className="text-[11px] text-[#787872]">Lokal & idempotent</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {/* RADIO */}
            <button
              type="button"
              disabled={jamBusy}
              onClick={onSendToRadio}
              className="p-2.5 text-left border border-[#2C2C2A] bg-[#111110] hover:border-[#F4F4F0] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-[#F4F4F0]">
                <span className="inline-flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-[#E13B22]" strokeWidth={2} />
                  <span>RADIO</span>
                </span>
                <span className="text-[10px] text-[#787872]">ROTATION</span>
              </div>
              <p className="mt-1 text-[11px] text-[#A8A8A0]">
                {lastRecording ? 'Take in Kanal laden & senden' : 'Aktives Deck live in Kanal'}
              </p>
            </button>

            {/* A TRACK */}
            <button
              type="button"
              disabled={jamBusy || !lastRecording}
              onClick={onProduceTrackZip}
              className="p-2.5 text-left border border-[#D98218] bg-[#111110] hover:bg-[#191610] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-[#D98218]">
                <span className="inline-flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5" strokeWidth={2} />
                  <span>A TRACK</span>
                </span>
                <span className="text-[10px]">SHA-256 ZIP</span>
              </div>
              <p className="mt-1 text-[11px] text-[#A8A8A0]">
                {lastRecording
                  ? 'Master + Release + Lyrics + Cover'
                  : 'Zuerst REC aufnehmen'}
              </p>
            </button>

            {/* A MIX */}
            <div className="p-2.5 border border-[#2C2C2A] bg-[#111110] flex flex-col justify-between gap-2">
              <button
                type="button"
                disabled={jamBusy}
                onClick={onExportMixBundle}
                className="text-left cursor-pointer disabled:opacity-40"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-[#F4F4F0]">
                  <span className="inline-flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-[#D98218]" strokeWidth={2} />
                    <span>A MIX</span>
                  </span>
                  <span className="text-[10px] text-[#787872]">4-SPUR ZIP</span>
                </div>
                <p className="mt-1 text-[11px] text-[#A8A8A0]">
                  Spur-Mixer, Groove & 30-Ton-Kette sichern
                </p>
              </button>
              <div className="pt-1 border-t border-[#1E1E1C] flex items-center justify-between">
                <input
                  ref={mixFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleMixFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => mixFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 text-[11px] text-[#A8A8A0] hover:text-[#F4F4F0] cursor-pointer"
                >
                  <Upload className="w-3 h-3" strokeWidth={1.75} />
                  <span>Mix-JSON laden</span>
                </button>
              </div>
            </div>

            {/* A VIDEO */}
            <div className="p-2.5 border border-[#2C2C2A] bg-[#111110] flex flex-col justify-between gap-2">
              {videoProgress ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#E13B22] tabular-nums">
                    <span>RENDERING .WEBM</span>
                    <span>
                      {formatClock(videoProgress.elapsedSec)} / {formatClock(videoProgress.totalSec)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onCancelVideo}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] border border-[#E13B22] text-[#E13B22] hover:bg-[#E13B22] hover:text-[#F4F4F0] cursor-pointer"
                  >
                    <X className="w-3 h-3" strokeWidth={2} />
                    <span>Abbrechen</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={jamBusy || !lastRecording}
                  onClick={onRenderVideo}
                  className="text-left cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-[#F4F4F0]">
                    <span className="inline-flex items-center gap-1.5">
                      <Film className="w-3.5 h-3.5 text-[#E13B22]" strokeWidth={2} />
                      <span>A VIDEO</span>
                    </span>
                    <span className="text-[10px] text-[#787872]">WEBM 720P</span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#A8A8A0]">
                    {lastRecording
                      ? 'Cover + Spektrum + Audio rendern'
                      : 'Zuerst REC aufnehmen'}
                  </p>
                </button>
              )}

              {renderedVideo && !videoProgress && (
                <a
                  href={renderedVideo.url}
                  download={renderedVideo.filename}
                  className="inline-flex items-center justify-between px-2 py-1 text-[11px] font-semibold border border-[#F4F4F0] bg-[#F4F4F0] text-[#0A0A0A] hover:bg-[#dcdcda]"
                >
                  <span className="inline-flex items-center gap-1">
                    <Download className="w-3 h-3" strokeWidth={2} />
                    <span>.webm laden</span>
                  </span>
                  <span className="tabular-nums">{formatBytes(renderedVideo.sizeBytes)}</span>
                </a>
              )}
            </div>
          </div>

          {(studioError || mixImportError) && (
            <p
              role="alert"
              className="px-2.5 py-1.5 text-[11px] border border-[#E13B22] bg-[#140A08] text-[#F4F4F0]"
            >
              {studioError || mixImportError}
            </p>
          )}
        </div>

        {/* Column 3: Honest External & Local Channels */}
        <div className="lg:col-span-4 p-4 space-y-2.5 bg-[#0A0A0A]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold tracking-wider text-[#A8A8A0]">
              Ausgabekanäle (Ehrlicher Status)
            </h3>
            <span className="text-[11px] text-[#787872]">Kein Fake-Publish</span>
          </div>

          <div className="divide-y divide-[#1E1E1C] border border-[#242422] bg-[#0D0D0C]">
            {/* Radio Local */}
            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <Disc3 className="w-3.5 h-3.5 text-[#D98218] shrink-0" strokeWidth={1.75} />
                  <span className="font-semibold text-[#F4F4F0]">Radio (Lokal)</span>
                  <span className="text-[10px] text-[#D98218] font-semibold">BEREIT · AKTIV</span>
                </div>
                <p className="text-[11px] text-[#787872] truncate">
                  {activeChannel.band} {activeChannel.frequency} · IndexedDB + Loop-Deck
                </p>
              </div>
              <button
                type="button"
                disabled={jamBusy}
                onClick={onSendToRadio}
                className="px-2 py-1 text-[11px] border border-[#F4F4F0] bg-[#F4F4F0] text-[#0A0A0A] font-semibold hover:bg-[#dcdcda] cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40"
              >
                Senden
              </button>
            </div>

            {/* Twitch */}
            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-[#F4F4F0]">Twitch</span>
                  <span className="text-[10px] text-[#E13B22] font-semibold">NICHT VERBUNDEN</span>
                </div>
                <p className="text-[11px] text-[#787872] truncate">
                  Kein OAuth / Stream-Key · Overlay-JSON kopierbar
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyPayload('twitch', buildTwitchOverlayJson())}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0] hover:border-[#F4F4F0] cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedChannel === 'twitch' ? (
                  <Check className="w-3 h-3 text-[#E13B22]" strokeWidth={2} />
                ) : (
                  <Copy className="w-3 h-3" strokeWidth={1.75} />
                )}
                <span>{copiedChannel === 'twitch' ? 'Kopiert' : 'Overlay-JSON'}</span>
              </button>
            </div>

            {/* SoundCloud */}
            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-[#F4F4F0]">SoundCloud</span>
                  <span className="text-[10px] text-[#E13B22] font-semibold">NICHT VERBUNDEN</span>
                </div>
                <p className="text-[11px] text-[#787872] truncate">
                  Keine API-Verbindung · Audio-Master + Tags lokal
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyPayload('soundcloud', buildSoundCloudMeta())}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0] hover:border-[#F4F4F0] cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedChannel === 'soundcloud' ? (
                  <Check className="w-3 h-3 text-[#E13B22]" strokeWidth={2} />
                ) : (
                  <Copy className="w-3 h-3" strokeWidth={1.75} />
                )}
                <span>{copiedChannel === 'soundcloud' ? 'Kopiert' : 'Tags & Text'}</span>
              </button>
            </div>

            {/* YouTube */}
            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-[#F4F4F0]">YouTube</span>
                  <span className="text-[10px] text-[#E13B22] font-semibold">NICHT VERBUNDEN</span>
                </div>
                <p className="text-[11px] text-[#787872] truncate">
                  Kein Google OAuth · .webm Export + Metadaten lokal
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyPayload('youtube', buildYouTubeMeta())}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0] hover:border-[#F4F4F0] cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedChannel === 'youtube' ? (
                  <Check className="w-3 h-3 text-[#E13B22]" strokeWidth={2} />
                ) : (
                  <Copy className="w-3 h-3" strokeWidth={1.75} />
                )}
                <span>{copiedChannel === 'youtube' ? 'Kopiert' : 'Video-Meta'}</span>
              </button>
            </div>

            {/* Social Media */}
            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-[#F4F4F0]">Social Media</span>
                  <span className="text-[10px] text-[#A8A8A0] font-semibold">ENTWURF-EXPORT</span>
                </div>
                <p className="text-[11px] text-[#787872] truncate">
                  Kein Auto-Post · Post-Text & Tags lokal kopieren
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyPayload('social', buildSocialPostDraft())}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0] hover:border-[#F4F4F0] cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedChannel === 'social' ? (
                  <Check className="w-3 h-3 text-[#E13B22]" strokeWidth={2} />
                ) : (
                  <Copy className="w-3 h-3" strokeWidth={1.75} />
                )}
                <span>{copiedChannel === 'social' ? 'Kopiert' : 'Post-Entwurf'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
