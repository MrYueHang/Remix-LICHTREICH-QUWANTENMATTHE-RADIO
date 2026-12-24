import { LocalCommandBar } from './components/LocalCommandBar';
import { CreativeLanding } from './components/CreativeLanding';
import type { LocalCommand } from './utils/localCommand';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import VoiceSettingsPanel from './components/VoiceSettingsPanel';
import {
  Circle,
  Disc3,
  Download,
  Layers,
  Plus,
  Radio,
  Sliders,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  RadioAudioEngine,
  createInitialDeckSnapshot,
  type EngineSnapshot,
} from './audio/RadioAudioEngine';
import { AsciiSpectrumVisualizer } from './components/AsciiSpectrumVisualizer';
import { ChannelSelector } from './components/ChannelSelector';
import { CoverDisplay } from './components/CoverDisplay';
import { DeckControls, type RecordedTakeInfo } from './components/DeckControls';
import { DjSpurMixer } from './components/DjSpurMixer';
import { DropZoneUploader, type DroppedMediaPayload } from './components/DropZoneUploader';
import { DualDeckConsole, type CatalogTrackOption } from './components/DualDeckConsole';
import { StationCueTicker } from './components/StationCueTicker';
import { ToneMatrix30 } from './components/ToneMatrix30';
import {
  UniversalInputSynthesizer,
  type SynthesizeRequestPayload,
} from './components/UniversalInputSynthesizer';
import { UniversalItemInspector } from './components/UniversalItemInspector';
import { SEQUENCES_30, type SequencePreset } from './sequencer30';
import type { ToneSpec30 } from './tones30';
import type {
  AppMode,
  CrossfaderCurve,
  DeckEqState,
  DeckId,
  GrooveStyle,
  RadioChannel,
  RadioManifest,
  RadioTrack,
  SpurLaneId,
  TransitionBars,
  TransitionStyle,
  UniversalRadioItem,
} from './types/radio';
import {
  ProductionStudioBar,
  type MixSessionPayload,
  type RenderedVideoInfo,
} from './components/ProductionStudioBar';
import {
  clearAllPersistedMedia,
  fileToDataUrl,
  loadMediaBlob,
  adoptRenamedChannels,
  loadPersistedRadioState,
  saveMediaBlob,
  savePersistedRadioState,
  type PersistedRadioState,
} from './utils/localPersistence';
import {
  makeJamRelease,
  masterHash,
  zipStore,
  type JamContext,
} from './utils/jamRelease';
import { registerSenderAnsage, speakStationCue, stopStationCueSpeech, zeigeAnsageStumm } from './utils/speechCue';
import {
  DEFAULT_SEED_UNIVERSAL_ITEMS,
  resolveChannelForId,
} from './utils/universalItemHelpers';
import { renderWorkVideo } from './utils/videoProducer';
import { studioKey, ladeBibliothek, mitBibliothek, hochladen, eintragZuTrack } from './utils/bibliothek';

function cleanTitleFromFilename(filename: string): string {
  return (
    filename
      .replace(/\.[^/.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Lokaler Track'
  );
}

function buildTrackTitleFromItem(item: UniversalRadioItem): string {
  const ref = item.source.ref.trim();
  if (item.source.kind === 'url') {
    try {
      const url = new URL(ref);
      const slug = url.pathname.split('/').filter(Boolean).pop();
      return slug ? `${url.hostname} / ${slug}`.slice(0, 48) : url.hostname;
    } catch {
      return ref.slice(0, 48) || 'URL-Signal';
    }
  }
  if (item.source.kind === 'photo') {
    return cleanTitleFromFilename(ref).slice(0, 48);
  }
  return ref.slice(0, 48) || 'Signal-Einspeisung';
}

function universalItemToTrack(
  item: UniversalRadioItem,
  channel: RadioChannel,
  customCover?: string
): RadioTrack {
  return {
    id: item.id,
    title: buildTrackTitleFromItem(item),
    artist: `HerrQünstla // ${item.source.kind.toUpperCase()}`,
    bpm: item.soundSpec.bpm,
    durationSec: 180,
    cover: customCover || channel.defaultCover,
    audioUrl: '',
    toneSequence: item.soundSpec.toneSequence,
    cue: item.lyricsPack.cues[0] || item.source.extractedEssence,
    isUploaded: true,
    universalItem: item,
  };
}

async function extractCoverBytes(
  coverUrl?: string
): Promise<{ ext: 'jpg' | 'png' | 'webp'; bytes: Uint8Array } | undefined> {
  if (!coverUrl) return undefined;
  try {
    if (coverUrl.startsWith('data:image/')) {
      const match = coverUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
      if (!match) return undefined;
      const rawExt = match[1].toLowerCase();
      const ext: 'jpg' | 'png' | 'webp' =
        rawExt === 'png' ? 'png' : rawExt === 'webp' ? 'webp' : 'jpg';
      const bin = atob(match[2]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { ext, bytes };
    }
    if (coverUrl.startsWith('/') || coverUrl.startsWith('blob:')) {
      const res = await fetch(coverUrl);
      if (!res.ok) return undefined;
      const mime = (res.headers.get('content-type') || '').toLowerCase();
      const ext: 'jpg' | 'png' | 'webp' = mime.includes('png')
        ? 'png'
        : mime.includes('webp')
        ? 'webp'
        : 'jpg';
      const bytes = new Uint8Array(await res.arrayBuffer());
      return bytes.length > 0 ? { ext, bytes } : undefined;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function normalizeManifest(raw: Record<string, unknown>): RadioManifest {
  const stationObj = raw.station as
    | { name?: string; tagline?: string; default_channel?: string }
    | undefined;
  const rawChannels = Array.isArray(raw.channels) ? raw.channels : [];

  const channels: RadioChannel[] = rawChannels.map((c: Record<string, unknown>, cIdx: number) => {
    const id = String(c.id ?? `channel-${cIdx}`);
    const code = String(c.code ?? '');
    const frequency = String(c.frequency ?? (code.replace(/^(FM|KANAL)\s*/i, '') || '01'));
    const band = String(c.band ?? 'KANAL');
    const name = String(c.name ?? id);
    const defaultCover = String(c.defaultCover ?? c.cover_url ?? '');
    const channelSeq = Array.isArray(c.toneSequence)
      ? (c.toneSequence as (number | null)[])
      : SEQUENCES_30[cIdx % SEQUENCES_30.length].steps;
    const rawTracks = Array.isArray(c.tracks) ? c.tracks : [];

    const tracks: RadioTrack[] = rawTracks.map((t: Record<string, unknown>, idx: number) => {
      const trackId = String(t.id ?? `${id}-${idx}`);
      const matchedSeed = DEFAULT_SEED_UNIVERSAL_ITEMS.find((s) => s.id === trackId);
      return {
        id: trackId,
        title: String(t.title ?? 'DRY KERN // 30-TON'),
        artist: String(t.artist ?? 'MrYueHang × HerrQünstla'),
        bpm: Number(t.bpm ?? 124),
        durationSec: Number(t.durationSec ?? 180),
        cover: String(t.cover ?? t.cover_url ?? defaultCover),
        audioUrl: String(t.audioUrl ?? t.audio_url ?? ''),
        toneSequence: Array.isArray(t.toneSequence)
          ? (t.toneSequence as (number | null)[])
          : channelSeq,
        cue: t.cue ? String(t.cue) : undefined,
        isUploaded: Boolean(t.isUploaded),
        ...(Array.isArray(t.styleTags) ? { styleTags: (t.styleTags as unknown[]).map(String) } : {}),
        ...(Array.isArray(t.melody) ? { melody: t.melody as (number | null)[] } : {}),
        ...(typeof t.melodyRoot === 'number' ? { melodyRoot: t.melodyRoot } : {}),
        ...(matchedSeed ? { universalItem: matchedSeed } : {}),
      };
    });

    registerSenderAnsage(String(c.stationCue ?? c.cue ?? name), id);
    return {
      id,
      frequency,
      band,
      name,
      shortLabel: String(c.shortLabel ?? `${band} ${frequency} ${name}`),
      statusTag: String(c.statusTag ?? 'ON AIR'),
      vibe: c.vibe ? String(c.vibe) : undefined,
      voiceEnabled: Boolean(c.voiceEnabled),
      pulseProfile: (c.pulseProfile as RadioChannel['pulseProfile']) ?? 'schnittkante',
      toneSequence: channelSeq,
      stationCue: String(c.stationCue ?? c.cue ?? name),
      defaultCover,
      tracks,
    };
  });

  return {
    stationTitle: String(
      raw.stationTitle ?? stationObj?.name ?? 'LICHTREICH // QUWANTENMATTHE RADIO'
    ),
    stationTagline: raw.stationTagline
      ? String(raw.stationTagline)
      : stationObj?.tagline,
    version: String(raw.version ?? '1.2.0'),
    defaultCrossfadeSec:
      typeof raw.defaultCrossfadeSec === 'number' ? raw.defaultCrossfadeSec : 3.5,
    defaultChannel: raw.defaultChannel
      ? String(raw.defaultChannel)
      : stationObj?.default_channel,
    channels,
  };
}

export default function App() {
  const [baseManifest, setBaseManifest] = useState<RadioManifest | null>(null);
  const [manifest, setManifest] = useState<RadioManifest | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [persistedState, setPersistedState] = useState<PersistedRadioState>(() =>
    loadPersistedRadioState()
  );

  const [activeChannelId, setActiveChannelId] = useState<string>(
    () => persistedState.activeChannelId ?? ''
  );
  const [trackIndexByChannel, setTrackIndexByChannel] = useState<Record<string, number>>(
    () => persistedState.trackIndexByChannel ?? {}
  );
  const [crossfadeSec, setCrossfadeSec] = useState<number>(
    () => persistedState.crossfadeSec ?? 3.5
  );
  const [volume, setVolume] = useState<number>(() => persistedState.volume ?? 0.85);

  const [universalItems, setUniversalItems] = useState<UniversalRadioItem[]>(
    () => persistedState.universalItems ?? []
  );
  const [selectedUniversalItemId, setSelectedUniversalItemId] = useState<string | null>(
    () => persistedState.universalItems?.[0]?.id ?? null
  );
  const [isSynthesizing, setIsSynthesizing] = useState<boolean>(false);
  const [synthError, setSynthError] = useState<string | null>(null);

  // Default: OFF (voiceEnabled: false)
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [cueText, setCueText] = useState<string>('');

  const [lastRecording, setLastRecording] = useState<RecordedTakeInfo | null>(null);
  const [lastRecordingWorkId, setLastRecordingWorkId] = useState<string | null>(null);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const lastRecordingUrlRef = useRef<string | null>(null);
  const [jamMic, setJamMic] = useState<boolean>(false);
  const [jamBusy, setJamBusy] = useState<boolean>(false);
  const jamLock = useRef<boolean>(false);
  const jamContext = useRef<JamContext | null>(null);

  const [workTitleOverride, setWorkTitleOverride] = useState<string | null>(null);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [videoProgress, setVideoProgress] = useState<{
    elapsedSec: number;
    totalSec: number;
  } | null>(null);
  const [renderedVideo, setRenderedVideo] = useState<RenderedVideoInfo | null>(null);
  const renderedVideoUrlRef = useRef<string | null>(null);
  const videoAbortRef = useRef<AbortController | null>(null);

  const [appMode, setAppMode] = useState<AppMode>('listen');
  const [showLanding, setShowLanding] = useState(
    () =>
      window.location.hash !== '#studio' &&
      !new URLSearchParams(window.location.search).get('kanal') &&
      !/^\/(folk|real-state-of-things)/i.test(window.location.pathname)
  );
  const [expertOpen, setExpertOpen] = useState<boolean>(false);

  const [snapshot, setSnapshot] = useState<EngineSnapshot>({
    isPlaying: false,
    isLoading: false,
    signalMode: 'idle',
    currentTimeSec: 0,
    durationSec: 0,
    isCrossfading: false,
    activeToneId: null,
    activeStepIndex: 0,
    intensity: 3,
    drive: 0.35,
    grooveStyle: 'auto',
    resolvedGroove: 'techno',
    laneMixer: {
      core: { muted: false, level: 0.9 },
      grid: { muted: false, level: 0.85 },
      shear: { muted: false, level: 0.8 },
      pulse: { muted: false, level: 0.85 },
    },
    laneActive: {
      core: false,
      grid: false,
      shear: false,
      pulse: false,
    },
    isRecording: false,
    recordingSec: 0,
    fullSpectrum: true,
    focusedDeckId: 'A',
    crossfader: 0,
    crossfaderCurve: 'smooth',
    decks: {
      A: createInitialDeckSnapshot('A'),
      B: createInitialDeckSnapshot('B'),
    },
    autoTransition: null,
  });

  useEffect(() => {
    return () => {
      if (lastRecordingUrlRef.current) {
        URL.revokeObjectURL(lastRecordingUrlRef.current);
      }
      if (renderedVideoUrlRef.current) {
        URL.revokeObjectURL(renderedVideoUrlRef.current);
      }
      videoAbortRef.current?.abort();
    };
  }, []);

  const engineRef = useRef<RadioAudioEngine | null>(null);
  const volumeRef = useRef<number>(volume);
  volumeRef.current = volume;

  const activeChannel: RadioChannel | null = useMemo(() => {
    if (!manifest || manifest.channels.length === 0) return null;
    return (
      manifest.channels.find((ch) => ch.id === activeChannelId) ??
      manifest.channels[0]
    );
  }, [manifest, activeChannelId]);

  const activeTrackIndex = useMemo(() => {
    if (!activeChannel || activeChannel.tracks.length === 0) return 0;
    const saved = trackIndexByChannel[activeChannel.id] ?? 0;
    return saved % activeChannel.tracks.length;
  }, [activeChannel, trackIndexByChannel]);

  const activeTrack: RadioTrack | null = useMemo(() => {
    if (!activeChannel || activeChannel.tracks.length === 0) return null;
    return activeChannel.tracks[activeTrackIndex] ?? activeChannel.tracks[0];
  }, [activeChannel, activeTrackIndex]);

  const activeSequence: (number | null)[] = useMemo(() => {
    return (
      activeTrack?.toneSequence ??
      activeChannel?.toneSequence ??
      SEQUENCES_30[0].steps
    );
  }, [activeChannel, activeTrack]);

  const activeBpm = activeTrack?.bpm ?? 124;

  const catalogOptions: CatalogTrackOption[] = useMemo(() => {
    if (!manifest) return [];
    const list: CatalogTrackOption[] = [];
    for (const ch of manifest.channels) {
      for (const tr of ch.tracks) {
        list.push({
          channelId: ch.id,
          channelLabel: `${ch.band} ${ch.frequency}`,
          profile: ch.pulseProfile,
          fallbackSequence: ch.toneSequence,
          track: tr,
        });
      }
    }
    return list;
  }, [manifest]);

  // Disable radio playlist auto-advance during Dual-Deck JAM mode, and preload decks cleanly
  useEffect(() => {
    engineRef.current?.setRadioAutoAdvanceEnabled(appMode !== 'jam');
    if (appMode !== 'jam' || !manifest || !engineRef.current || catalogOptions.length === 0) {
      return;
    }
    const engine = engineRef.current;
    if (!snapshot.decks.A.trackId) {
      const primary =
        catalogOptions.find(
          (o) => o.channelId === activeChannel?.id && o.track.id === activeTrack?.id
        ) ?? catalogOptions[0];
      if (primary) {
        void engine.loadDeckTrack('A', primary.track, primary.profile, {
          autoplay: false,
          fallbackSequence: primary.fallbackSequence,
        });
      }
    }
    if (!snapshot.decks.B.trackId) {
      const secondary =
        catalogOptions.find((o) => o.channelId !== activeChannel?.id) ??
        catalogOptions[1] ??
        catalogOptions[0];
      if (secondary) {
        void engine.loadDeckTrack('B', secondary.track, secondary.profile, {
          autoplay: false,
          fallbackSequence: secondary.fallbackSequence,
        });
      }
    }
  }, [
    appMode,
    activeChannel?.id,
    activeTrack?.id,
    catalogOptions,
    manifest,
    snapshot.decks.A.trackId,
    snapshot.decks.B.trackId,
  ]);

  const activeUniversalItem: UniversalRadioItem | null = useMemo(() => {
    if (activeTrack?.universalItem) return activeTrack.universalItem;
    if (!selectedUniversalItemId) return null;
    return universalItems.find((it) => it.id === selectedUniversalItemId) ?? null;
  }, [activeTrack?.universalItem, selectedUniversalItemId, universalItems]);

  useEffect(() => {
    setWorkTitleOverride(null);
  }, [activeTrack?.id]);

  const effectiveWorkTitle =
    workTitleOverride ??
    activeTrack?.title ??
    activeUniversalItem?.source.ref ??
    'HerrQünstla Jam';

  const activeWorkId =
    lastRecordingWorkId ?? activeTrack?.id ?? activeUniversalItem?.id ?? 'entwurf-lokal';

  const totalPersistedTracks = useMemo(() => {
    return Object.values(persistedState.uploadedTracksByChannel).reduce(
      (sum, list) => sum + list.length,
      0
    );
  }, [persistedState.uploadedTracksByChannel]);

  useEffect(() => {
    if (!activeChannelId) return;
    const nextState: PersistedRadioState = {
      ...persistedState,
      activeChannelId,
      trackIndexByChannel,
      crossfadeSec,
      volume,
      universalItems,
    };
    savePersistedRadioState(nextState);
  }, [
    activeChannelId,
    crossfadeSec,
    persistedState,
    trackIndexByChannel,
    universalItems,
    volume,
  ]);

  const stateRef = useRef({
    activeChannel,
    activeTrackIndex,
    crossfadeSec,
    ttsEnabled,
  });
  stateRef.current = {
    activeChannel,
    activeTrackIndex,
    crossfadeSec,
    ttsEnabled,
  };

  const triggerCueAnnouncement = useCallback((text: string, forceSpeak = false) => {
    setCueText(text);

    if (forceSpeak || stateRef.current.ttsEnabled) {
      speakStationCue(text, {
        onStart: () => {
          setIsSpeaking(true);
          engineRef.current?.setDucking(true);
        },
        onEnd: () => {
          setIsSpeaking(false);
          engineRef.current?.setDucking(false);
        },
      });
    } else {
      zeigeAnsageStumm(text);
      setIsSpeaking(false);
      engineRef.current?.setDucking(false);
    }
  }, []);

  useEffect(() => {
    const engine = new RadioAudioEngine({
      onSnapshot: (next) => setSnapshot(next),
      onDurationResolved: (trackId, resolvedDuration) => {
        setManifest((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            channels: prev.channels.map((ch) => ({
              ...ch,
              tracks: ch.tracks.map((tr) =>
                tr.id === trackId
                  ? { ...tr, durationSec: Math.round(resolvedDuration) }
                  : tr
              ),
            })),
          };
        });
      },
      onAutoAdvance: () => {
        const { activeChannel: ch, activeTrackIndex: idx, crossfadeSec: fade } = stateRef.current;
        if (!ch || ch.tracks.length === 0) return;
        const nextIdx = (idx + 1) % ch.tracks.length;
        const nextTrack = ch.tracks[nextIdx];

        setTrackIndexByChannel((prev) => ({ ...prev, [ch.id]: nextIdx }));
        void engine.playTrack(nextTrack, ch.pulseProfile, {
          crossfadeSec: fade,
          fallbackSequence: ch.toneSequence,
        });
        triggerCueAnnouncement(nextTrack.cue || ch.stationCue);
      },
    });

    engine.setVolume(volumeRef.current);
    engineRef.current = engine;

    return () => {
      stopStationCueSpeech();
      engine.dispose();
      engineRef.current = null;
    };
  }, [triggerCueAnnouncement]);

  useEffect(() => {
    let cancelled = false;
    fetch('/radio-manifest.json', { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<Record<string, unknown>>;
      })
      .then((raw) => {
        if (cancelled) return;
        const normalized = normalizeManifest(raw);
        setBaseManifest(normalized);

        const stored = adoptRenamedChannels(
          loadPersistedRadioState(),
          normalized.channels.map((ch) => ch.id)
        );
        const merged: RadioManifest = {
          ...normalized,
          channels: normalized.channels.map((ch) => {
            const customCover = stored.customCoverByChannel[ch.id];
            const existingTrackIds = new Set(ch.tracks.map((tr) => tr.id));
            const customTracks = (stored.uploadedTracksByChannel[ch.id] ?? []).filter(
              (tr) => !existingTrackIds.has(tr.id)
            );
            return {
              ...ch,
              defaultCover: customCover || ch.defaultCover,
              tracks: [...ch.tracks, ...customTracks],
            };
          }),
        };

        setManifest(merged);
        void ladeBibliothek().then((eintraege) => {
          if (eintraege.length) setManifest((prev) => (prev ? mitBibliothek(prev, eintraege) : prev));
        });
        if (stored.crossfadeSec === undefined) {
          setCrossfadeSec(normalized.defaultCrossfadeSec);
        }

        const urlChannelId = (() => {
          try {
            const q = new URLSearchParams(window.location.search).get('kanal');
            const raw = (q || window.location.pathname.replace(/^\/+|\/+$/g, '') || window.location.hash.replace(/^#/, ''))
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-|-$/g, '');
            if (!raw) return '';
            const hit = merged.channels.find((c) => c.id === raw || c.id.startsWith(raw) || raw.startsWith(`${c.id}-`));
            return hit ? hit.id : '';
          } catch {
            return '';
          }
        })();

        const startChannelId =
          urlChannelId ||
          (stored.activeChannelId &&
            merged.channels.some((c) => c.id === stored.activeChannelId) &&
            stored.activeChannelId) ||
          normalized.defaultChannel ||
          merged.channels[0]?.id ||
          '';

        const startChannel =
          merged.channels.find((c) => c.id === startChannelId) ?? merged.channels[0];
        if (startChannel) {
          setActiveChannelId(startChannel.id);
          setCueText(startChannel.stationCue);
          setTtsEnabled(Boolean(startChannel.voiceEnabled));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError('Manifest (/radio-manifest.json) konnte nicht geladen werden.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleTogglePlay = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !activeChannel || !activeTrack) return;

    if (snapshot.isPlaying) {
      engine.pause();
    } else if (snapshot.signalMode !== 'idle') {
      void engine.resume(
        activeTrack,
        activeChannel.pulseProfile,
        crossfadeSec,
        activeChannel.toneSequence
      );
    } else {
      void engine.playTrack(activeTrack, activeChannel.pulseProfile, {
        crossfadeSec,
        fallbackSequence: activeChannel.toneSequence,
      });
      // Beim Einschalten meldet sich zuerst der Sender selbst.
      triggerCueAnnouncement(activeChannel.stationCue);
    }
  }, [
    activeChannel,
    activeTrack,
    crossfadeSec,
    snapshot.isPlaying,
    snapshot.signalMode,
    triggerCueAnnouncement,
  ]);

  const handleSelectChannel = useCallback(
    (channelId: string) => {
      if (!manifest) return;
      const targetChannel = manifest.channels.find((ch) => ch.id === channelId);
      if (!targetChannel) return;

      setActiveChannelId(channelId);
      const idx =
        (trackIndexByChannel[channelId] ?? 0) %
        Math.max(1, targetChannel.tracks.length);
      const targetTrack = targetChannel.tracks[idx];
      if (targetTrack?.universalItem) {
        setSelectedUniversalItemId(targetTrack.universalItem.id);
      }

      triggerCueAnnouncement(targetChannel.stationCue);

      if (snapshot.isPlaying && targetTrack && engineRef.current) {
        void engineRef.current.playTrack(targetTrack, targetChannel.pulseProfile, {
          crossfadeSec,
          fallbackSequence: targetChannel.toneSequence,
        });
      }
    },
    [crossfadeSec, manifest, snapshot.isPlaying, trackIndexByChannel, triggerCueAnnouncement]
  );

  const handleSelectTrack = useCallback(
    (index: number) => {
      if (!activeChannel || !engineRef.current) return;
      const targetTrack = activeChannel.tracks[index];
      if (!targetTrack) return;

      if (targetTrack.universalItem) {
        setSelectedUniversalItemId(targetTrack.universalItem.id);
      }

      setTrackIndexByChannel((prev) => ({ ...prev, [activeChannel.id]: index }));
      triggerCueAnnouncement(targetTrack.cue || activeChannel.stationCue);
      void engineRef.current.playTrack(targetTrack, activeChannel.pulseProfile, {
        crossfadeSec,
        fallbackSequence: activeChannel.toneSequence,
      });
    },
    [activeChannel, crossfadeSec, triggerCueAnnouncement]
  );

  const handleNextTrack = useCallback(() => {
    if (!activeChannel || activeChannel.tracks.length === 0) return;
    const nextIdx = (activeTrackIndex + 1) % activeChannel.tracks.length;
    handleSelectTrack(nextIdx);
  }, [activeChannel, activeTrackIndex, handleSelectTrack]);

  const handleSeek = useCallback(
    (targetSec: number) => {
      if (!engineRef.current || !activeTrack || !activeChannel) return;
      engineRef.current.seek(
        targetSec,
        activeTrack,
        activeChannel.pulseProfile,
        activeChannel.toneSequence
      );
    },
    [activeChannel, activeTrack]
  );

  const handleChangeBpm = useCallback(
    (nextBpm: number) => {
      if (!activeChannel || !activeTrack) return;
      const clamped = Math.max(60, Math.min(180, nextBpm));
      engineRef.current?.updateBpm(clamped);

      setManifest((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          channels: prev.channels.map((ch) => {
            if (ch.id !== activeChannel.id) return ch;
            return {
              ...ch,
              tracks: ch.tracks.map((tr, idx) =>
                idx === activeTrackIndex ? { ...tr, bpm: clamped } : tr
              ),
            };
          }),
        };
      });
    },
    [activeChannel, activeTrack, activeTrackIndex]
  );

  const handleChangeCrossfade = useCallback((sec: number) => {
    setCrossfadeSec(sec);
    engineRef.current?.updateCrossfadeSetting(sec);
  }, []);

  const handleChangeVolume = useCallback((vol: number) => {
    setVolume(vol);
    engineRef.current?.setVolume(vol);
  }, []);

  const handleChangeIntensity = useCallback((level: 1 | 2 | 3 | 4) => {
    engineRef.current?.setIntensity(level);
  }, []);

  const handleChangeDrive = useCallback((nextDrive: number) => {
    engineRef.current?.setDrive(nextDrive);
  }, []);

  const handleChangeGrooveStyle = useCallback((style: GrooveStyle) => {
    engineRef.current?.setGrooveStyle(style);
  }, []);

  const handleChangeLane = useCallback(
    (lane: SpurLaneId, patch: Partial<{ muted: boolean; level: number }>) => {
      engineRef.current?.setLaneConfig(lane, patch);
    },
    []
  );

  const handleToggleFullSpectrum = useCallback(() => {
    engineRef.current?.setFullSpectrum(!snapshot.fullSpectrum);
  }, [snapshot.fullSpectrum]);

  const handlePreviewTone = useCallback((tone: ToneSpec30) => {
    engineRef.current?.previewTone(tone.id);
  }, []);

  const handleFocusDeck = useCallback((deckId: DeckId) => {
    engineRef.current?.setFocusedDeck(deckId);
  }, []);

  const handleLoadDeckTrack = useCallback((deckId: DeckId, option: CatalogTrackOption) => {
    engineRef.current?.setFocusedDeck(deckId);
    void engineRef.current?.loadDeckTrack(deckId, option.track, option.profile, {
      autoplay: false,
      fallbackSequence: option.fallbackSequence,
    });
  }, []);

  const handleToggleDeckPlay = useCallback(
    (deckId: DeckId) => {
      const fallbackOpt =
        deckId === 'A'
          ? catalogOptions.find(
              (o) => o.channelId === activeChannel?.id && o.track.id === activeTrack?.id
            ) ?? catalogOptions[0]
          : catalogOptions.find((o) => o.channelId !== activeChannel?.id) ??
            catalogOptions[1] ??
            catalogOptions[0];

      void engineRef.current?.toggleDeckPlay(
        deckId,
        fallbackOpt?.track,
        fallbackOpt?.profile,
        fallbackOpt?.fallbackSequence
      );
    },
    [activeChannel?.id, activeTrack?.id, catalogOptions]
  );

  const handleSeekDeck = useCallback((deckId: DeckId, sec: number) => {
    engineRef.current?.seekDeck(deckId, sec);
  }, []);

  const handleSetCuePoint = useCallback((deckId: DeckId) => {
    engineRef.current?.setDeckCuePoint(deckId);
  }, []);

  const handleCueHold = useCallback((deckId: DeckId, active: boolean) => {
    engineRef.current?.jumpDeckToCue(deckId, active);
  }, []);

  const handleTogglePfl = useCallback(
    (deckId: DeckId) => {
      engineRef.current?.setDeckPfl(deckId, !snapshot.decks[deckId].pflEnabled);
    },
    [snapshot.decks]
  );

  const handleSyncDeck = useCallback((deckId: DeckId) => {
    engineRef.current?.syncDeck(deckId);
  }, []);

  const handleChangeDeckBpm = useCallback((deckId: DeckId, bpm: number) => {
    engineRef.current?.setDeckBpm(deckId, bpm);
  }, []);

  const handleChangeDeckVolume = useCallback((deckId: DeckId, vol: number) => {
    engineRef.current?.setDeckVolume(deckId, vol);
  }, []);

  const handleChangeDeckEq = useCallback((deckId: DeckId, patch: Partial<DeckEqState>) => {
    engineRef.current?.setDeckEq(deckId, patch);
  }, []);

  const handleChangeCrossfader = useCallback((value: number) => {
    engineRef.current?.setCrossfader(value);
  }, []);

  const handleChangeCrossfaderCurve = useCallback((curve: CrossfaderCurve) => {
    engineRef.current?.setCrossfaderCurve(curve);
  }, []);

  const handleStartAutoTransition = useCallback(
    (fromDeck: DeckId, style: TransitionStyle, bars: TransitionBars) => {
      engineRef.current?.startAutoTransition(fromDeck, style, bars);
    },
    []
  );

  const handleCancelAutoTransition = useCallback(() => {
    engineRef.current?.cancelAutoTransition();
  }, []);

  const handleClearRecording = useCallback(() => {
    if (lastRecordingUrlRef.current) {
      URL.revokeObjectURL(lastRecordingUrlRef.current);
      lastRecordingUrlRef.current = null;
    }
    if (renderedVideoUrlRef.current) {
      URL.revokeObjectURL(renderedVideoUrlRef.current);
      renderedVideoUrlRef.current = null;
    }
    setRenderedVideo(null);
    setLastRecording(null);
    setLastRecordingWorkId(null);
    setRecordingError(null);
    setStudioError(null);
  }, []);

  const handleToggleRecord = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || jamLock.current) return;
    jamLock.current = true;
    setJamBusy(true);
    setRecordingError(null);
    setStudioError(null);

    try {
      if (snapshot.isRecording) {
        const take = await engine.stopRecording();
        if (!take) throw new Error('Keine Audiodaten aufgenommen (Mixer-Ausgang prüfen).');
        if (lastRecordingUrlRef.current) {
          URL.revokeObjectURL(lastRecordingUrlRef.current);
        }
        if (renderedVideoUrlRef.current) {
          URL.revokeObjectURL(renderedVideoUrlRef.current);
          renderedVideoUrlRef.current = null;
          setRenderedVideo(null);
        }
        const url = URL.createObjectURL(take.blob);
        lastRecordingUrlRef.current = url;
        const context = jamContext.current ?? {
          channelId: activeChannel?.id ?? 'lichtreich',
          bpm: activeBpm,
          capturedAt: new Date().toISOString(),
          input: 'deck' as const,
        };
        const stamp = context.capturedAt.replace(/[^0-9]/g, '').slice(0, 14);
        const sha = await masterHash(take.blob);
        setLastRecordingWorkId(`jam-${sha}`);
        setLastRecording({
          id: `rec-${stamp}`,
          url,
          filename: `lichtreich-${context.channelId}-${stamp}.${take.ext}`,
          durationSec: Math.max(1, Math.round(take.durationSec)),
          sizeBytes: take.blob.size,
          blob: take.blob,
          context,
        });
      } else {
        jamContext.current = {
          channelId: activeChannel?.id ?? 'lichtreich',
          bpm: activeBpm,
          capturedAt: new Date().toISOString(),
          input: jamMic ? 'deck+mic' : 'deck',
        };
        if (jamMic) {
          await engine.enableJamMic();
        }
        if (!engine.startRecording()) {
          throw new Error('Browser unterstützt Audio-Aufnahme (MediaRecorder) hier nicht.');
        }
      }
    } catch (error) {
      engine.disableJamMic();
      setRecordingError(
        error instanceof Error ? error.message : 'Jam-Aufnahme fehlgeschlagen.'
      );
    } finally {
      jamLock.current = false;
      setJamBusy(false);
    }
  }, [activeChannel?.id, activeBpm, jamMic, snapshot.isRecording]);

  const handleProduceJam = useCallback(async () => {
    if (!lastRecording || jamLock.current) return;
    jamLock.current = true;
    setJamBusy(true);
    setRecordingError(null);
    setStudioError(null);
    try {
      const coverUrl = activeTrack?.cover || activeChannel?.defaultCover;
      const coverBytes = await extractCoverBytes(coverUrl);
      const release = await makeJamRelease({
        ...lastRecording,
        extras: {
          title: effectiveWorkTitle,
          sourceKind: activeUniversalItem?.source.kind,
          sourceRef: activeUniversalItem?.source.ref,
          soundSpec: {
            bpm: activeBpm,
            groove:
              snapshot.grooveStyle === 'auto'
                ? snapshot.resolvedGroove
                : snapshot.grooveStyle,
            intensity: snapshot.intensity,
            drive: snapshot.drive,
            fullSpectrum: snapshot.fullSpectrum,
            styleTags: activeUniversalItem?.soundSpec.styleTags ?? [
              snapshot.resolvedGroove,
              snapshot.fullSpectrum ? 'vollspektrum' : 'dry',
            ],
            toneSequence: activeSequence,
          },
          lyricsPack: activeUniversalItem
            ? {
                mode: activeUniversalItem.lyricsPack.mode,
                cues: activeUniversalItem.lyricsPack.cues,
                structuredLyrics: activeUniversalItem.lyricsPack.structuredLyrics,
                generatorPrompt: activeUniversalItem.lyricsPack.generatorPrompt,
              }
            : activeTrack?.cue
            ? { mode: 'cues', cues: [activeTrack.cue] }
            : undefined,
          coverBytes,
        },
      });
      const url = URL.createObjectURL(release.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = release.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Release-Export fehlgeschlagen.';
      setRecordingError(msg);
      setStudioError(msg);
    } finally {
      jamLock.current = false;
      setJamBusy(false);
    }
  }, [
    activeBpm,
    activeChannel?.defaultCover,
    activeSequence,
    activeTrack?.cover,
    activeTrack?.cue,
    activeUniversalItem,
    effectiveWorkTitle,
    lastRecording,
    snapshot.drive,
    snapshot.fullSpectrum,
    snapshot.grooveStyle,
    snapshot.intensity,
    snapshot.resolvedGroove,
  ]);

  const handleLoadRecordingToDeck = useCallback(async () => {
    if (!lastRecording || !activeChannel || jamLock.current) return;
    jamLock.current = true;
    setJamBusy(true);
    setRecordingError(null);
    setStudioError(null);
    try {
      const blobKey = `jam-${await masterHash(lastRecording.blob)}`;
      const existingIdx = activeChannel.tracks.findIndex((track) => track.id === blobKey);
      if (existingIdx >= 0) {
        const existingTrack = activeChannel.tracks[existingIdx];
        setTrackIndexByChannel((prev) => ({
          ...prev,
          [activeChannel.id]: existingIdx,
        }));
        triggerCueAnnouncement(existingTrack.cue || activeChannel.stationCue);
        if (engineRef.current) {
          void engineRef.current.playTrack(existingTrack, activeChannel.pulseProfile, {
            crossfadeSec,
            fallbackSequence: activeChannel.toneSequence,
          });
        }
        return;
      }

      await saveMediaBlob(blobKey, lastRecording.blob);
      if (!(await loadMediaBlob(blobKey))) {
        throw new Error(
          'Lokale Sicherung fehlgeschlagen. Master separat herunterladen.'
        );
      }

      const fallbackTitle = `Mitschnitt ${activeChannel.frequency} (${new Date().toLocaleTimeString(
        'de-DE',
        { hour: '2-digit', minute: '2-digit' }
      )})`;
      const title = workTitleOverride?.trim() || fallbackTitle;
      const newTrack: RadioTrack = {
        id: blobKey,
        title,
        artist: 'HerrQünstla // Live-Mitschnitt',
        bpm: activeBpm,
        durationSec: lastRecording.durationSec,
        cover: activeTrack?.cover || activeChannel.defaultCover,
        audioUrl: `idb://${blobKey}`,
        toneSequence: activeSequence,
        cue: `${activeChannel.band} ${activeChannel.frequency} · ${title}`,
        isUploaded: true,
        ...(activeUniversalItem ? { universalItem: activeUniversalItem } : {}),
      };

      const nextIdx = activeChannel.tracks.length;
      setPersistedState((prev) => ({
        ...prev,
        uploadedTracksByChannel: {
          ...prev.uploadedTracksByChannel,
          [activeChannel.id]: [
            ...(prev.uploadedTracksByChannel[activeChannel.id] ?? []),
            newTrack,
          ],
        },
      }));

      setManifest((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          channels: prev.channels.map((ch) =>
            ch.id === activeChannel.id
              ? { ...ch, tracks: [...ch.tracks, newTrack] }
              : ch
          ),
        };
      });

      setTrackIndexByChannel((prev) => ({
        ...prev,
        [activeChannel.id]: nextIdx,
      }));

      triggerCueAnnouncement(newTrack.cue || activeChannel.stationCue);
      if (engineRef.current) {
        void engineRef.current.playTrack(newTrack, activeChannel.pulseProfile, {
          crossfadeSec,
          fallbackSequence: activeSequence,
        });
      }
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Lokale Sicherung fehlgeschlagen.';
      setRecordingError(msg);
      setStudioError(msg);
    } finally {
      jamLock.current = false;
      setJamBusy(false);
    }
  }, [
    activeBpm,
    activeChannel,
    activeSequence,
    activeTrack?.cover,
    activeUniversalItem,
    crossfadeSec,
    lastRecording,
    triggerCueAnnouncement,
    workTitleOverride,
  ]);

  const handleSendToRadio = useCallback(() => {
    if (lastRecording) {
      void handleLoadRecordingToDeck();
      return;
    }
    if (!activeChannel || !activeTrack || !engineRef.current) return;
    triggerCueAnnouncement(activeTrack.cue || activeChannel.stationCue);
    void engineRef.current.playTrack(activeTrack, activeChannel.pulseProfile, {
      crossfadeSec,
      fallbackSequence: activeSequence,
    });
  }, [
    activeChannel,
    activeSequence,
    activeTrack,
    crossfadeSec,
    handleLoadRecordingToDeck,
    lastRecording,
    triggerCueAnnouncement,
  ]);

  const handleExportMixBundle = useCallback(() => {
    if (!activeChannel) return;
    setStudioError(null);
    const payload: MixSessionPayload = {
      schema: 'herrquenstla.mix-session/1',
      exportedAt: new Date().toISOString(),
      workId: activeWorkId,
      title: effectiveWorkTitle,
      channelId: activeChannel.id,
      bpm: activeBpm,
      grooveStyle: snapshot.grooveStyle,
      intensity: snapshot.intensity,
      drive: snapshot.drive,
      fullSpectrum: snapshot.fullSpectrum,
      laneMixer: snapshot.laneMixer,
      toneSequence: activeSequence,
      ...(activeUniversalItem ? { universalItemId: activeUniversalItem.id } : {}),
    };
    const encoder = new TextEncoder();
    const entries: { name: string; bytes: Uint8Array }[] = [
      {
        name: 'mix-session.json',
        bytes: encoder.encode(JSON.stringify(payload, null, 2)),
      },
    ];
    if (activeUniversalItem?.lyricsPack.structuredLyrics?.trim()) {
      entries.push({
        name: 'lyrics.txt',
        bytes: encoder.encode(activeUniversalItem.lyricsPack.structuredLyrics.trim()),
      });
    }
    const zipBlob = zipStore(entries);
    const slug =
      effectiveWorkTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 28) || 'herrquenstla';
    const url = URL.createObjectURL(zipBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slug}-mix-session.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }, [
    activeBpm,
    activeChannel,
    activeSequence,
    activeUniversalItem,
    activeWorkId,
    effectiveWorkTitle,
    snapshot.drive,
    snapshot.fullSpectrum,
    snapshot.grooveStyle,
    snapshot.intensity,
    snapshot.laneMixer,
  ]);

  const handleImportMixSession = useCallback(
    (session: MixSessionPayload) => {
      const engine = engineRef.current;
      if (!engine || !activeChannel || !activeTrack) return;
      setStudioError(null);
      const clampedBpm = Math.max(60, Math.min(180, session.bpm));
      engine.updateBpm(clampedBpm);
      engine.setGrooveStyle(session.grooveStyle);
      engine.setIntensity(session.intensity);
      engine.setDrive(session.drive);
      engine.setFullSpectrum(session.fullSpectrum);
      engine.setLaneConfig('core', session.laneMixer.core);
      engine.setLaneConfig('grid', session.laneMixer.grid);
      engine.setLaneConfig('shear', session.laneMixer.shear);
      engine.setLaneConfig('pulse', session.laneMixer.pulse);
      engine.updateSequence(session.toneSequence);
      setWorkTitleOverride(session.title);

      setManifest((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          channels: prev.channels.map((ch) => {
            if (ch.id !== activeChannel.id) return ch;
            return {
              ...ch,
              tracks: ch.tracks.map((tr, idx) =>
                idx === activeTrackIndex
                  ? {
                      ...tr,
                      bpm: clampedBpm,
                      toneSequence: [...session.toneSequence],
                    }
                  : tr
              ),
            };
          }),
        };
      });
      triggerCueAnnouncement(`MIX GELADEN // ${session.title} · ${clampedBpm} BPM`);
    },
    [activeChannel, activeTrack, activeTrackIndex, triggerCueAnnouncement]
  );

  const handleRenderVideo = useCallback(async () => {
    if (!lastRecording || !activeChannel || jamLock.current) return;
    jamLock.current = true;
    setJamBusy(true);
    setStudioError(null);

    const controller = new AbortController();
    videoAbortRef.current = controller;
    setVideoProgress({ elapsedSec: 0, totalSec: Math.max(1, lastRecording.durationSec) });

    try {
      const result = await renderWorkVideo({
        audioBlob: lastRecording.blob,
        title: effectiveWorkTitle,
        workId: activeWorkId,
        channelLabel: `${activeChannel.band} ${activeChannel.frequency} ${activeChannel.name}`,
        bpm: activeBpm,
        grooveLabel:
          snapshot.grooveStyle === 'auto'
            ? snapshot.resolvedGroove
            : snapshot.grooveStyle,
        coverUrl: activeTrack?.cover || activeChannel.defaultCover,
        cueLine:
          activeUniversalItem?.lyricsPack.cues[0] ||
          activeTrack?.cue ||
          activeChannel.stationCue,
        signal: controller.signal,
        onProgress: (elapsedSec, totalSec) => {
          setVideoProgress({ elapsedSec, totalSec });
        },
      });

      if (renderedVideoUrlRef.current) {
        URL.revokeObjectURL(renderedVideoUrlRef.current);
      }
      const url = URL.createObjectURL(result.blob);
      renderedVideoUrlRef.current = url;
      setRenderedVideo({
        url,
        filename: result.filename,
        durationSec: result.durationSec,
        sizeBytes: result.blob.size,
      });
    } catch (error) {
      setStudioError(
        error instanceof Error ? error.message : 'Lokales Video-Rendering fehlgeschlagen.'
      );
    } finally {
      videoAbortRef.current = null;
      setVideoProgress(null);
      jamLock.current = false;
      setJamBusy(false);
    }
  }, [
    activeBpm,
    activeChannel,
    activeTrack?.cover,
    activeTrack?.cue,
    activeUniversalItem?.lyricsPack.cues,
    activeWorkId,
    effectiveWorkTitle,
    lastRecording,
    snapshot.grooveStyle,
    snapshot.resolvedGroove,
  ]);

  const handleCancelVideo = useCallback(() => {
    videoAbortRef.current?.abort();
  }, []);

  const handleSelectPreset = useCallback(
    (preset: SequencePreset) => {
      if (!activeChannel || !activeTrack) return;
      engineRef.current?.updateBpm(preset.bpm);
      engineRef.current?.updateSequence(preset.steps);

      setManifest((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          channels: prev.channels.map((ch) => {
            if (ch.id !== activeChannel.id) return ch;
            return {
              ...ch,
              tracks: ch.tracks.map((tr, idx) =>
                idx === activeTrackIndex
                  ? { ...tr, bpm: preset.bpm, toneSequence: [...preset.steps] }
                  : tr
              ),
            };
          }),
        };
      });
      triggerCueAnnouncement(`${preset.label}`);
    },
    [activeChannel, activeTrack, activeTrackIndex, triggerCueAnnouncement]
  );

  const handleToggleStepTone = useCallback(
    (stepIndex: number, nextToneId: number | null) => {
      if (!activeChannel || !activeTrack) return;
      const focusedSeq =
        appMode === 'jam'
          ? snapshot.decks[snapshot.focusedDeckId].toneSequence
          : activeSequence;
      const nextSeq = [...focusedSeq];
      nextSeq[stepIndex] = nextToneId;
      engineRef.current?.updateSequence(nextSeq);
      if (nextToneId !== null) {
        engineRef.current?.previewTone(nextToneId);
      }

      if (appMode !== 'jam' || snapshot.decks[snapshot.focusedDeckId].trackId === activeTrack.id) {
        setManifest((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            channels: prev.channels.map((ch) => {
              if (ch.id !== activeChannel.id) return ch;
              return {
                ...ch,
                tracks: ch.tracks.map((tr, idx) =>
                  idx === activeTrackIndex ? { ...tr, toneSequence: nextSeq } : tr
                ),
              };
            }),
          };
        });
      }
    },
    [
      activeChannel,
      activeSequence,
      activeTrack,
      activeTrackIndex,
      appMode,
      snapshot.decks,
      snapshot.focusedDeckId,
    ]
  );

  const handleUpdateFullSequence = useCallback(
    (nextSeq: (number | null)[]) => {
      if (!activeChannel || !activeTrack || nextSeq.length === 0) return;
      engineRef.current?.updateSequence(nextSeq);

      if (appMode !== 'jam' || snapshot.decks[snapshot.focusedDeckId].trackId === activeTrack.id) {
        setManifest((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            channels: prev.channels.map((ch) => {
              if (ch.id !== activeChannel.id) return ch;
              return {
                ...ch,
                tracks: ch.tracks.map((tr, idx) =>
                  idx === activeTrackIndex ? { ...tr, toneSequence: [...nextSeq] } : tr
                ),
              };
            }),
          };
        });
      }
      triggerCueAnnouncement(
        nextSeq.length >= 30
          ? 'VOLLSPEKTRUM +++30 SEQUENZ GELADEN (T01–T30)'
          : `${nextSeq.length}-STEP SEQUENZ AKTUALISIERT`
      );
    },
    [
      activeChannel,
      activeTrack,
      activeTrackIndex,
      appMode,
      snapshot.decks,
      snapshot.focusedDeckId,
      triggerCueAnnouncement,
    ]
  );

  // Eine Stimme antippen heißt: sie hören wollen. Darum geht die Stimme dabei an.
  const handleSpeakStation = useCallback(() => {
    if (!activeChannel) return;
    setTtsEnabled(true);
    triggerCueAnnouncement(activeChannel.stationCue, true);
  }, [activeChannel, triggerCueAnnouncement]);

  const handleToggleTts = useCallback(() => {
    setTtsEnabled((prev) => {
      const next = !prev;
      if (!next) {
        stopStationCueSpeech();
        setIsSpeaking(false);
        engineRef.current?.setDucking(false);
      } else if (activeChannel) {
        speakStationCue(cueText || activeChannel.stationCue, {
          onStart: () => {
            setIsSpeaking(true);
            engineRef.current?.setDucking(true);
          },
          onEnd: () => {
            setIsSpeaking(false);
            engineRef.current?.setDucking(false);
          },
        });
      }
      return next;
    });
  }, [activeChannel, cueText]);

  const handleFilesAccepted = useCallback(
    async ({ audioFiles, imageFiles, bpmOverride }: DroppedMediaPayload) => {
      if (!activeChannel) return;

      let uploadedImageDataUrl: string | null = null;
      if (imageFiles.length > 0) {
        try {
          uploadedImageDataUrl = await fileToDataUrl(imageFiles[0]);
        } catch {
          uploadedImageDataUrl = null;
        }
      }

      if (audioFiles.length === 0 && uploadedImageDataUrl) {
        setPersistedState((prev) => ({
          ...prev,
          customCoverByChannel: {
            ...prev.customCoverByChannel,
            [activeChannel.id]: uploadedImageDataUrl!,
          },
        }));

        setManifest((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            channels: prev.channels.map((ch) => {
              if (ch.id !== activeChannel.id) return ch;
              return {
                ...ch,
                defaultCover: uploadedImageDataUrl!,
                tracks: ch.tracks.map((tr, idx) =>
                  idx === activeTrackIndex
                    ? { ...tr, cover: uploadedImageDataUrl! }
                    : tr
                ),
              };
            }),
          };
        });
        return;
      }

      if (audioFiles.length > 0) {
        const baseBpm = bpmOverride ?? activeTrack?.bpm ?? 128;
        const coverToUse = uploadedImageDataUrl || activeChannel.defaultCover;

        // Mit Studio-Schlüssel: dauerhaft online in die Radio-Bibliothek (für alle Hörer).
        const key = studioKey();
        if (key) {
          try {
            const onlineTracks: RadioTrack[] = [];
            for (const file of audioFiles) {
              const eintrag = await hochladen(file, activeChannel.id, key);
              onlineTracks.push({ ...eintragZuTrack(eintrag, activeChannel), bpm: baseBpm, cover: coverToUse });
            }
            const firstOnlineIndex = activeChannel.tracks.length;
            setManifest((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                channels: prev.channels.map((ch) =>
                  ch.id === activeChannel.id ? { ...ch, tracks: [...ch.tracks, ...onlineTracks] } : ch
                ),
              };
            });
            setTrackIndexByChannel((prev) => ({ ...prev, [activeChannel.id]: firstOnlineIndex }));
            const first = onlineTracks[0];
            triggerCueAnnouncement(first.cue || activeChannel.stationCue);
            if (engineRef.current) {
              void engineRef.current.playTrack(first, activeChannel.pulseProfile, {
                crossfadeSec,
                fallbackSequence: activeChannel.toneSequence,
              });
            }
            return 'online';
          } catch (err) {
            console.warn('Radio-Bibliothek: Upload fehlgeschlagen, speichere lokal', err);
          }
        }

        const newTracks: RadioTrack[] = [];
        for (let i = 0; i < audioFiles.length; i++) {
          const file = audioFiles[i];
          const blobKey = `track-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`;
          await saveMediaBlob(blobKey, file);
          const title = cleanTitleFromFilename(file.name);
          newTracks.push({
            id: blobKey,
            title,
            artist: 'Lokaler Upload',
            bpm: baseBpm,
            durationSec: 180,
            cover: coverToUse,
            audioUrl: `idb://${blobKey}`,
            toneSequence: activeChannel.toneSequence,
            cue: `${activeChannel.band} ${activeChannel.frequency} · ${title} · Lokale Einspeisung (${baseBpm} BPM)`,
            isUploaded: true,
          });
        }

        setPersistedState((prev) => ({
          ...prev,
          customCoverByChannel: uploadedImageDataUrl
            ? {
                ...prev.customCoverByChannel,
                [activeChannel.id]: uploadedImageDataUrl,
              }
            : prev.customCoverByChannel,
          uploadedTracksByChannel: {
            ...prev.uploadedTracksByChannel,
            [activeChannel.id]: [
              ...(prev.uploadedTracksByChannel[activeChannel.id] ?? []),
              ...newTracks,
            ],
          },
        }));

        const firstNewIndex = activeChannel.tracks.length;
        setManifest((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            channels: prev.channels.map((ch) =>
              ch.id === activeChannel.id
                ? {
                    ...ch,
                    defaultCover: uploadedImageDataUrl || ch.defaultCover,
                    tracks: [...ch.tracks, ...newTracks],
                  }
                : ch
            ),
          };
        });

        setTrackIndexByChannel((prev) => ({
          ...prev,
          [activeChannel.id]: firstNewIndex,
        }));

        const firstTrack = newTracks[0];
        triggerCueAnnouncement(firstTrack.cue || activeChannel.stationCue);
        if (engineRef.current) {
          void engineRef.current.playTrack(firstTrack, activeChannel.pulseProfile, {
            crossfadeSec,
            fallbackSequence: activeChannel.toneSequence,
          });
        }
        return 'lokal';
      }
      return 'lokal';
    },
    [activeChannel, activeTrack, activeTrackIndex, crossfadeSec, triggerCueAnnouncement]
  );

  const handleClearPersisted = useCallback(() => {
    void clearAllPersistedMedia();
    setPersistedState((prev) => ({
      ...prev,
      uploadedTracksByChannel: {},
      customCoverByChannel: {},
    }));
    if (baseManifest) {
      setManifest(baseManifest);
      setTrackIndexByChannel({});
    }
  }, [baseManifest]);

  const handleLoadUniversalItemIntoDeck = useCallback(
    (item: UniversalRadioItem, coverOverride?: string) => {
      if (!manifest) return;
      const targetChannel =
        resolveChannelForId(manifest.channels, item.soundSpec.channelId) ??
        activeChannel ??
        manifest.channels[0];
      if (!targetChannel) return;

      const existingIdx = targetChannel.tracks.findIndex((t) => t.id === item.id);
      let trackToPlay: RadioTrack;
      let targetIndex = existingIdx;

      if (existingIdx >= 0) {
        trackToPlay = targetChannel.tracks[existingIdx];
      } else {
        trackToPlay = universalItemToTrack(item, targetChannel, coverOverride);
        targetIndex = targetChannel.tracks.length;

        setManifest((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            channels: prev.channels.map((ch) =>
              ch.id === targetChannel.id
                ? { ...ch, tracks: [...ch.tracks, trackToPlay] }
                : ch
            ),
          };
        });

        setPersistedState((prev) => ({
          ...prev,
          uploadedTracksByChannel: {
            ...prev.uploadedTracksByChannel,
            [targetChannel.id]: [
              ...(prev.uploadedTracksByChannel[targetChannel.id] ?? []),
              trackToPlay,
            ],
          },
        }));
      }

      setSelectedUniversalItemId(item.id);
      setActiveChannelId(targetChannel.id);
      setTrackIndexByChannel((prev) => ({
        ...prev,
        [targetChannel.id]: targetIndex,
      }));

      const cue =
        item.lyricsPack.cues[0] ||
        item.source.extractedEssence ||
        targetChannel.stationCue;
      triggerCueAnnouncement(cue, item.lyricsPack.voiceEnabled);

      if (engineRef.current) {
        engineRef.current.setGrooveStyle('auto');
        void engineRef.current.playTrack(trackToPlay, targetChannel.pulseProfile, {
          crossfadeSec,
          fallbackSequence: item.soundSpec.toneSequence,
        });
      }
    },
    [activeChannel, crossfadeSec, manifest, triggerCueAnnouncement]
  );

  const handleSynthesize = useCallback(
    async (payload: SynthesizeRequestPayload) => {
      setIsSynthesizing(true);
      setSynthError(null);
      try {
        const response = await fetch('/api/synthesize-radio-item', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: payload.kind,
            ref: payload.ref,
            content: payload.content,
            lyricMode: payload.lyricMode,
            voiceEnabled: payload.voiceEnabled,
            preferredChannelId: payload.preferredChannelId,
            styleExpansion: payload.styleExpansion ?? [],
            imageBase64: payload.imageBase64,
            imageMimeType: payload.imageMimeType,
          }),
        });

        // Kein blindes response.json(): eine HTML-Fehlerseite (z. B. 404) ergab früher den „JSON-Fehler“.
        const rawBody = await response.text();
        let data: { item?: UniversalRadioItem; error?: string } = {};
        try {
          data = rawBody ? (JSON.parse(rawBody) as typeof data) : {};
        } catch {
          data = { error: `Signal-Synthese nicht erreichbar (HTTP ${response.status}).` };
        }
        if (!response.ok || !data.item) {
          throw new Error(data.error || `HTTP ${response.status}`);
        }

        const item = data.item;
        setUniversalItems((prev) => [item, ...prev]);
        setSelectedUniversalItemId(item.id);

        if (item.lyricsPack.voiceEnabled) {
          setTtsEnabled(true);
        }

        handleLoadUniversalItemIntoDeck(item, payload.imageDataUrl);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Signal-Synthese fehlgeschlagen.';
        setSynthError(msg);
      } finally {
        setIsSynthesizing(false);
      }
    },
    [handleLoadUniversalItemIntoDeck]
  );

  const handleImportJson = useCallback(
    (item: UniversalRadioItem) => {
      setSynthError(null);
      setUniversalItems((prev) => [item, ...prev.filter((existing) => existing.id !== item.id)]);
      setSelectedUniversalItemId(item.id);
      if (item.lyricsPack.voiceEnabled) {
        setTtsEnabled(true);
      }
      handleLoadUniversalItemIntoDeck(item);
    },
    [handleLoadUniversalItemIntoDeck]
  );

  const handleApplySequenceToMatrix = useCallback(
    (item: UniversalRadioItem) => {
      if (!activeChannel || !activeTrack) return;
      engineRef.current?.updateBpm(item.soundSpec.bpm);
      engineRef.current?.updateSequence(item.soundSpec.toneSequence);

      setManifest((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          channels: prev.channels.map((ch) => {
            if (ch.id !== activeChannel.id) return ch;
            return {
              ...ch,
              tracks: ch.tracks.map((tr, idx) =>
                idx === activeTrackIndex
                  ? {
                      ...tr,
                      bpm: item.soundSpec.bpm,
                      toneSequence: [...item.soundSpec.toneSequence],
                    }
                  : tr
              ),
            };
          }),
        };
      });

      triggerCueAnnouncement(
        item.lyricsPack.cues[0] || `Matrix geladen · ${item.soundSpec.bpm} BPM`
      );
    },
    [activeChannel, activeTrack, activeTrackIndex, triggerCueAnnouncement]
  );

  const handleDeleteUniversalItem = useCallback(
    (id: string) => {
      const isSeed = DEFAULT_SEED_UNIVERSAL_ITEMS.some((s) => s.id === id);
      setUniversalItems((prev) => {
        const next = prev.filter((item) => item.id !== id);
        setSelectedUniversalItemId((curr) =>
          curr === id ? next[0]?.id ?? null : curr
        );
        return next;
      });

      setPersistedState((prev) => {
        const nextTracksByChannel: Record<string, RadioTrack[]> = {};
        for (const [chId, list] of Object.entries(prev.uploadedTracksByChannel)) {
          nextTracksByChannel[chId] = list.filter((t) => t.id !== id);
        }
        const dismissed = new Set(prev.dismissedSeedIds ?? []);
        if (isSeed) dismissed.add(id);
        return {
          ...prev,
          uploadedTracksByChannel: nextTracksByChannel,
          dismissedSeedIds: Array.from(dismissed),
        };
      });

      setManifest((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          channels: prev.channels.map((ch) => ({
            ...ch,
            tracks: ch.tracks.filter((t) => t.id !== id),
          })),
        };
      });
    },
    []
  );

  const handleLocalCommand = (command: LocalCommand): string => {
    if(command.kind==='mode'){setAppMode(command.mode);return 'Ansicht angefordert.';}
    if(command.kind==='social'){setAppMode('produce');return 'PRODUCE geöffnet: Social-Entwurf im Produktions-Hub. Nichts veröffentlicht.';}
    if(!engineRef.current) return 'Audio-Engine noch nicht bereit.';
    if(command.kind==='volume'){handleChangeVolume(command.value);return 'Pegel angefordert.';}
    if(command.kind==='cancel-transition'){handleCancelAutoTransition();return 'Übergangsabbruch angefordert.';}
    if(command.kind==='record'){
      if(jamBusy||jamLock.current)return 'Aufnahme beschäftigt.';
      if(snapshot.isRecording===command.active)return 'Aufnahmestatus bereits erreicht.';
      if(command.active&&(jamMic||!snapshot.isPlaying&&!snapshot.decks.A.isPlaying&&!snapshot.decks.B.isPlaying))return 'Für Mikrofon oder Start ohne Signal bitte REC direkt bedienen.';
      if(command.active&&lastRecording)return 'Vorhandener Take: bitte REC direkt bedienen, damit er nicht versehentlich ersetzt wird.';
      void handleToggleRecord();return 'REC angefordert; tatsächlichen Status prüfen.';
    }
    if(appMode!=='jam')return 'Zuerst JAM öffnen.';
    if(command.kind==='crossfader'){handleCancelAutoTransition();handleChangeCrossfader(command.value);return 'Crossfader angefordert.';}
    if(command.kind==='bpm'){
      const d=snapshot.decks[command.deck];
      if(!d.trackId||d.isLoading)return 'Deck noch nicht bereit.';
      handleChangeDeckBpm(command.deck,command.value);return 'Tempo angefordert.';
    }
    const from=snapshot.decks[command.deck], to=snapshot.decks[command.deck==='A'?'B':'A'];
    if(!from.isPlaying||from.isLoading||to.isLoading||!to.trackId)return 'Quell- und Zieldeck zuerst vorbereiten.';
    handleStartAutoTransition(command.deck,command.style,command.bars);
    return 'Übergang angefordert; Countdown und Deckstatus prüfen.';
  };

  if (loadError) {
    return (
      <main className="min-h-screen bg-[#0A0A0A] text-[#F4F4F0] flex items-center justify-center p-6">
        <div className="max-w-md border border-[#E13B22] bg-[#111110] p-6">
          <p className="text-xs font-semibold text-[#E13B22]">MANIFEST-FEHLER</p>
          <p className="mt-2 text-sm text-[#F4F4F0]">{loadError}</p>
        </div>
      </main>
    );
  }

  // Einfacher Import: Audio/Bilder irgendwo auf die Seite ziehen -> landen im aktiven Kanal.
  const [pageDragActive, setPageDragActive] = useState(false);
  const [pageDropNote, setPageDropNote] = useState<string | null>(null);
  const activeChannelNameForDrop = manifest?.channels.find((c) => c.id === activeChannelId)?.name ?? 'Kanal';
  useEffect(() => {
    const isFileDrag = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    let depth = 0;
    const onEnter = (e: DragEvent) => { if (!isFileDrag(e)) return; depth += 1; setPageDragActive(true); };
    const onLeave = (e: DragEvent) => { if (!isFileDrag(e)) return; depth = Math.max(0, depth - 1); if (depth === 0) setPageDragActive(false); };
    const onOver = (e: DragEvent) => { if (isFileDrag(e)) e.preventDefault(); };
    const onDrop = (e: DragEvent) => {
      if (!isFileDrag(e)) return;
      depth = 0;
      setPageDragActive(false);
      if (e.defaultPrevented) return; // die Drop-Zone im Expertenbereich hat es schon übernommen
      e.preventDefault();
      const files = Array.from(e.dataTransfer?.files ?? []);
      const audioFiles = files.filter((f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac|webm)$/i.test(f.name));
      const imageFiles = files.filter((f) => f.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(f.name));
      if (audioFiles.length === 0 && imageFiles.length === 0) {
        setPageDropNote('Keine Audio- oder Bilddatei erkannt (mp3, wav, ogg, flac, m4a, jpg, png).');
      } else {
        const parts: string[] = [];
        if (audioFiles.length) parts.push(`${audioFiles.length} Stück${audioFiles.length > 1 ? 'e' : ''}`);
        if (imageFiles.length) parts.push(`${imageFiles.length} Cover`);
        setPageDropNote(`${parts.join(' + ')} werden übernommen …`);
        void Promise.resolve(handleFilesAccepted({ audioFiles, imageFiles })).then((wo) => {
          const hinweis = wo === 'online' ? 'jetzt online für alle Hörer' : 'bleibt in diesem Browser gespeichert';
          setPageDropNote(`${parts.join(' + ')} in ${activeChannelNameForDrop} übernommen (${hinweis}).`);
          window.setTimeout(() => setPageDropNote(null), 6000);
        });
        return;
      }
      window.setTimeout(() => setPageDropNote(null), 6000);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('dragover', onOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleFilesAccepted, activeChannelNameForDrop]);

  if (!manifest || !activeChannel) {
    return (
      <main className="min-h-screen bg-[#0A0A0A] text-[#F4F4F0] flex items-center justify-center p-6">
        <p className="text-xs tracking-wider text-[#A8A8A0]">
          LADE RADIO-MANIFEST…
        </p>
      </main>
    );
  }

  if (showLanding) return <CreativeLanding onEnter={mode=>{setAppMode(mode);setShowLanding(false);window.history.replaceState(null,'','#studio');}} />;

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-[#F4F4F0] flex flex-col">
      {pageDragActive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0A0A]/85 border-4 border-dashed border-[#E13B22] pointer-events-none">
          <div className="text-center px-6">
            <div className="text-2xl font-bold tracking-tight">Loslassen</div>
            <div className="mt-2 text-sm text-[#A8A8A0]">Stücke und Cover landen in {activeChannelNameForDrop}</div>
          </div>
        </div>
      )}
      {pageDropNote && (
        <div role="status" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-[#F4F4F0] text-[#0A0A0A] text-sm font-medium px-4 py-2.5 shadow-lg max-w-[90vw]">
          {pageDropNote}
        </div>
      )}
      {/* Top Bar: 3-Zone Constructivist Header */}
      <header className="border-b border-[#242422] bg-[#0A0A0A]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 min-h-14 py-2 flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
          <span className="text-sm sm:text-base font-bold tracking-tight text-[#F4F4F0] whitespace-nowrap shrink-0">
            {manifest.stationTitle}
          </span>

          <div className="hidden md:flex items-center gap-4 text-xs text-[#A8A8A0] whitespace-nowrap">
            <span>{activeChannel.band} {activeChannel.frequency}</span>
            <span aria-hidden="true">/</span>
            <span>{activeChannel.name}</span>
            <span aria-hidden="true">/</span>
            <span className={snapshot.isPlaying ? 'text-[#E13B22] font-semibold' : 'text-[#787872]'}>
              {snapshot.isPlaying ? activeChannel.statusTag : 'BEREIT'}
            </span>
          </div>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleToggleTts}
              aria-pressed={ttsEnabled}
              className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                ttsEnabled
                  ? 'border-[#F4F4F0] bg-[#F4F4F0] text-[#0A0A0A]'
                  : 'border-[#2C2C2A] bg-[#111110] text-[#F4F4F0] hover:border-[#F4F4F0]'
              }`}
            >
              {ttsEnabled ? (
                <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              ) : (
                <VolumeX className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
              <span>{ttsEnabled ? 'STIMME AN' : 'STIMME AUS'}</span>
            </button>
            <VoiceSettingsPanel />
          </div>
        </div>
      </header>

      {/* Main Workspace Container */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto border-x border-[#242422] flex flex-col">
        {/* Reduced Mode Navigation Toolbar: LISTEN / JAM / PRODUCE + EXPERTE */}
        <div
          role="navigation"
          aria-label="Arbeitsmodus"
          className="border-b border-[#242422] bg-[#111110] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Studio-Modi">
            {(
              [
                { id: 'listen', label: 'LISTEN', sub: 'Radio & Kanäle', icon: Radio },
                { id: 'jam', label: 'JAM', sub: '2 Decks · Mix & Takt', icon: Disc3 },
                { id: 'produce', label: 'PRODUCE', sub: 'Rec · Track · Video', icon: Layers },
              ] as const
            ).map((mode) => {
              const Icon = mode.icon;
              const active = appMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setAppMode(mode.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? mode.id === 'jam'
                        ? 'bg-[#E13B22] border-[#E13B22] text-[#F4F4F0]'
                        : mode.id === 'produce'
                        ? 'bg-[#D98218] border-[#D98218] text-[#0A0A0A]'
                        : 'bg-[#F4F4F0] border-[#F4F4F0] text-[#0A0A0A]'
                      : 'bg-[#0A0A0A] border-[#2C2C2A] text-[#A8A8A0] hover:border-[#F4F4F0] hover:text-[#F4F4F0]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" strokeWidth={2} />
                  <span>{mode.label}</span>
                  <span
                    className={`hidden sm:inline text-[10px] font-normal ${
                      active
                        ? mode.id === 'jam'
                          ? 'text-[#F4F4F0]/85'
                          : 'text-[#0A0A0A]/75'
                        : 'text-[#787872]'
                    }`}
                  >
                    · {mode.sub}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setExpertOpen((v) => !v)}
              aria-pressed={expertOpen}
              className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                expertOpen
                  ? 'bg-[#D98218] border-[#D98218] text-[#0A0A0A]'
                  : 'bg-[#0A0A0A] border-[#2C2C2A] text-[#A8A8A0] hover:border-[#F4F4F0] hover:text-[#F4F4F0]'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" strokeWidth={2} />
              <span>
                {expertOpen ? 'EXPERTE: AN' : 'EXPERTE: AUS'}
              </span>
            </button>
          </div>
        </div>

        <LocalCommandBar onCommand={handleLocalCommand} />

        {/* MODE 1: LISTEN (Clean Constructivist Radio Deck) */}
        {appMode === 'listen' && (
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <aside className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#242422] flex flex-col bg-[#0A0A0A]">
              <ChannelSelector
                channels={manifest.channels}
                activeChannelId={activeChannel.id}
                isPlaying={snapshot.isPlaying}
                onSelectChannel={handleSelectChannel}
              />

              <DeckControls
                tracks={activeChannel.tracks}
                activeTrackIndex={activeTrackIndex}
                isPlaying={snapshot.isPlaying}
                isLoading={snapshot.isLoading}
                signalMode={snapshot.signalMode}
                currentTimeSec={snapshot.currentTimeSec}
                durationSec={snapshot.durationSec}
                bpm={activeBpm}
                crossfadeSec={crossfadeSec}
                volume={volume}
                isRecording={snapshot.isRecording}
                recordingSec={snapshot.recordingSec}
                lastRecording={lastRecording}
                recordingError={recordingError}
                jamMic={jamMic}
                jamBusy={jamBusy}
                showRecordingControls={expertOpen}
                onTogglePlay={handleTogglePlay}
                onNextTrack={handleNextTrack}
                onSelectTrack={handleSelectTrack}
                onSeek={handleSeek}
                onChangeBpm={handleChangeBpm}
                onChangeCrossfade={handleChangeCrossfade}
                onChangeVolume={handleChangeVolume}
                onToggleRecord={() => void handleToggleRecord()}
                onChangeJamMic={setJamMic}
                onProduceJam={() => void handleProduceJam()}
                onLoadRecordingToDeck={() => void handleLoadRecordingToDeck()}
                onClearRecording={handleClearRecording}
              />
            </aside>

            <section
              aria-label="Sendebühne"
              className="lg:col-span-7 flex flex-col justify-between bg-[#0A0A0A]"
            >
              <CoverDisplay
                channel={activeChannel}
                track={activeTrack}
                isPlaying={snapshot.isPlaying}
                isCrossfading={snapshot.isCrossfading}
                signalMode={snapshot.signalMode}
                activeToneLabel={snapshot.activeToneLabel}
                analyser={engineRef.current?.getAnalyser() ?? null}
                fullSpectrum={snapshot.fullSpectrum}
                onToggleFullSpectrum={handleToggleFullSpectrum}
              />

              <StationCueTicker
                channelId={activeChannel.id}
                channelName={activeChannel.name}
                cueText={cueText || activeChannel.stationCue}
                ttsEnabled={ttsEnabled}
                isSpeaking={isSpeaking}
                onSpeakStation={handleSpeakStation}
              />
            </section>
          </div>
        )}

        {/* MODE 2: JAM (Mixxx × djay × DJ.Studio Dual-Deck Cockpit) */}
        {appMode === 'jam' && (
          <div className="flex flex-col">
            <DualDeckConsole
              decks={snapshot.decks}
              focusedDeckId={snapshot.focusedDeckId}
              crossfader={snapshot.crossfader}
              crossfaderCurve={snapshot.crossfaderCurve}
              autoTransition={snapshot.autoTransition}
              volume={volume}
              catalogOptions={catalogOptions}
              isRecording={snapshot.isRecording}
              recordingSec={snapshot.recordingSec}
              jamMic={jamMic}
              jamBusy={jamBusy}
              lastRecording={lastRecording}
              recordingError={recordingError}
              expertOpen={expertOpen}
              onFocusDeck={handleFocusDeck}
              onLoadTrack={handleLoadDeckTrack}
              onTogglePlay={handleToggleDeckPlay}
              onSeekDeck={handleSeekDeck}
              onSetCuePoint={handleSetCuePoint}
              onCueHold={handleCueHold}
              onTogglePfl={handleTogglePfl}
              onSyncDeck={handleSyncDeck}
              onChangeDeckBpm={handleChangeDeckBpm}
              onChangeDeckVolume={handleChangeDeckVolume}
              onChangeDeckEq={handleChangeDeckEq}
              onChangeCrossfader={handleChangeCrossfader}
              onChangeCrossfaderCurve={handleChangeCrossfaderCurve}
              onStartAutoTransition={handleStartAutoTransition}
              onCancelAutoTransition={handleCancelAutoTransition}
              onChangeVolume={handleChangeVolume}
              onToggleRecord={() => void handleToggleRecord()}
              onChangeJamMic={setJamMic}
              onProduceJam={() => void handleProduceJam()}
              onToggleExpert={() => setExpertOpen((v) => !v)}
            />

            <AsciiSpectrumVisualizer
              analyser={engineRef.current?.getAnalyser() ?? null}
              isPlaying={snapshot.isPlaying}
              signalMode={snapshot.signalMode}
              activeToneLabel={snapshot.decks[snapshot.focusedDeckId].activeToneLabel}
              fullSpectrum={snapshot.fullSpectrum}
              onToggleFullSpectrum={handleToggleFullSpectrum}
            />

            <StationCueTicker
              channelId={activeChannel.id}
              channelName={activeChannel.name}
              cueText={cueText || activeChannel.stationCue}
              ttsEnabled={ttsEnabled}
              isSpeaking={isSpeaking}
              onSpeakStation={handleSpeakStation}
            />
          </div>
        )}

        {/* MODE 3: PRODUCE (Capture, Universal Input, Werk-ID, 4 Outputs & Channels) */}
        {appMode === 'produce' && (
          <div className="flex flex-col">
            {/* Direct Recording & Drop-Zone Strip */}
            <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-[#242422] bg-[#0A0A0A]">
              <div className="lg:col-span-5 p-4 border-b lg:border-b-0 lg:border-r border-[#242422] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold tracking-wider text-[#F4F4F0]">
                    LIVE-AUFNAHME & MASTER-TAKE
                  </h2>
                  <span className="text-[11px] text-[#787872]">
                    {activeChannel.band} {activeChannel.frequency}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleRecord()}
                    disabled={jamBusy}
                    aria-pressed={snapshot.isRecording}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold tracking-wider border transition-colors cursor-pointer whitespace-nowrap tabular-nums disabled:opacity-40 ${
                      snapshot.isRecording
                        ? 'bg-[#E13B22] border-[#F4F4F0] text-[#F4F4F0]'
                        : 'bg-[#111110] border-[#2C2C2A] text-[#F4F4F0] hover:border-[#E13B22]'
                    }`}
                  >
                    {snapshot.isRecording ? (
                      <>
                        <Square className="w-3 h-3 fill-current" strokeWidth={2} />
                        <span>STOPP · {snapshot.recordingSec}s</span>
                      </>
                    ) : (
                      <>
                        <Circle className="w-3 h-3 fill-[#E13B22] text-[#E13B22]" strokeWidth={2} />
                        <span>REC AUFNEHMEN</span>
                      </>
                    )}
                  </button>

                  <label className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={jamMic}
                      disabled={snapshot.isRecording || jamBusy}
                      onChange={(e) => setJamMic(e.target.checked)}
                      className="accent-[#E13B22]"
                    />
                    <span>JAM MIC</span>
                  </label>
                </div>

                {recordingError && (
                  <p role="alert" className="text-[11px] text-[#E13B22]">
                    {recordingError}
                  </p>
                )}

                {lastRecording && !snapshot.isRecording && (
                  <div className="px-3 py-2 border border-[#2C2C2A] bg-[#111110] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#D98218] font-semibold tabular-nums">
                      TAKE · {lastRecording.durationSec}s · {Math.round(lastRecording.sizeBytes / 1024)} KB
                    </span>
                    <div className="flex items-center gap-1.5">
                      <a
                        href={lastRecording.url}
                        download={lastRecording.filename}
                        className="inline-flex items-center gap-1 px-2 py-1 bg-[#F4F4F0] text-[#0A0A0A] font-semibold"
                      >
                        <Download className="w-3 h-3" strokeWidth={2} />
                        <span>Master</span>
                      </a>
                      <button
                        type="button"
                        disabled={jamBusy}
                        onClick={() => void handleLoadRecordingToDeck()}
                        className="inline-flex items-center gap-1 px-2 py-1 border border-[#2C2C2A] bg-[#0A0A0A] text-[#F4F4F0] hover:border-[#F4F4F0] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" strokeWidth={2} />
                        <span>Ins Deck</span>
                      </button>
                      <button
                        type="button"
                        disabled={jamBusy}
                        onClick={handleClearRecording}
                        aria-label="Aufnahme verwerfen"
                        className="p-1 text-[#787872] hover:text-[#E13B22] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" strokeWidth={2} />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="lg:col-span-7">
                <DropZoneUploader
                  activeChannelName={activeChannel.name}
                  defaultBpm={activeBpm}
                  persistedTrackCount={totalPersistedTracks}
                  onFilesAccepted={handleFilesAccepted}
                  onClearPersisted={handleClearPersisted}
                />
              </div>
            </div>

            <ProductionStudioBar
              workTitle={effectiveWorkTitle}
              onChangeWorkTitle={setWorkTitleOverride}
              activeWorkId={activeWorkId}
              activeChannel={activeChannel}
              activeTrack={activeTrack}
              activeItem={activeUniversalItem}
              bpm={activeBpm}
              grooveStyle={snapshot.grooveStyle}
              resolvedGroove={snapshot.resolvedGroove}
              intensity={snapshot.intensity}
              drive={snapshot.drive}
              fullSpectrum={snapshot.fullSpectrum}
              laneMixer={snapshot.laneMixer}
              activeSequence={activeSequence}
              lastRecording={lastRecording}
              jamBusy={jamBusy}
              videoProgress={videoProgress}
              renderedVideo={renderedVideo}
              studioError={studioError}
              onSendToRadio={handleSendToRadio}
              onProduceTrackZip={() => void handleProduceJam()}
              onExportMixBundle={handleExportMixBundle}
              onImportMixSession={handleImportMixSession}
              onRenderVideo={() => void handleRenderVideo()}
              onCancelVideo={handleCancelVideo}
            />

            <section
              aria-label="Universal-Signal-Studio"
              className="border-t border-[#242422] grid grid-cols-1 lg:grid-cols-12 bg-[#0A0A0A]"
            >
              <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#242422]">
                <UniversalInputSynthesizer
                  channels={manifest.channels}
                  activeChannelId={activeChannel.id}
                  isSynthesizing={isSynthesizing}
                  error={synthError}
                  onSynthesize={handleSynthesize}
                  onImportJson={handleImportJson}
                />
              </div>
              <div className="lg:col-span-7">
                <UniversalItemInspector
                  items={universalItems}
                  selectedItemId={selectedUniversalItemId}
                  channels={manifest.channels}
                  onSelectItem={setSelectedUniversalItemId}
                  onLoadIntoDeck={(item) => handleLoadUniversalItemIntoDeck(item)}
                  onApplySequenceToMatrix={handleApplySequenceToMatrix}
                  onTriggerCue={(text) => triggerCueAnnouncement(text, true)}
                  onDeleteItem={handleDeleteUniversalItem}
                />
              </div>
            </section>
          </div>
        )}

        {/* EXPERT LAYER: 4-Spur-Synthese, 30-Ton-Matrix, Vollspektrum & Universal-Input */}
        {expertOpen && (
          <section
            aria-label="Experten-Synthese-Deck"
            className="border-t-2 border-[#D98218] bg-[#0A0A0A] flex flex-col"
          >
            <div className="px-4 py-2.5 border-b border-[#242422] bg-[#14120D] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Sliders className="w-3.5 h-3.5 text-[#D98218]" strokeWidth={2} />
                <h2 className="text-xs font-semibold tracking-wider text-[#F4F4F0]">
                  EXPERTENEBENE · 4-SPUR-SYNTHESE · 30-TON-MATRIX · VOLLSPEKTRUM
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-[#A8A8A0]">Ziel-Deck:</span>
                {(['A', 'B'] as const).map((dId) => (
                  <button
                    key={dId}
                    type="button"
                    onClick={() => handleFocusDeck(dId)}
                    className={`px-2.5 py-1 text-[11px] font-semibold border cursor-pointer ${
                      snapshot.focusedDeckId === dId
                        ? dId === 'A'
                          ? 'bg-[#E13B22] border-[#E13B22] text-[#F4F4F0]'
                          : 'bg-[#D98218] border-[#D98218] text-[#0A0A0A]'
                        : 'bg-[#0A0A0A] border-[#2C2C2A] text-[#A8A8A0] hover:text-[#F4F4F0]'
                    }`}
                  >
                    DECK {dId}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleToggleFullSpectrum}
                  aria-pressed={snapshot.fullSpectrum}
                  className={`px-2.5 py-1 text-[11px] font-semibold border cursor-pointer ${
                    snapshot.fullSpectrum
                      ? 'bg-[#F4F4F0] border-[#F4F4F0] text-[#0A0A0A]'
                      : 'bg-[#0A0A0A] border-[#2C2C2A] text-[#A8A8A0] hover:text-[#F4F4F0]'
                  }`}
                >
                  {snapshot.fullSpectrum ? 'VOLLSPEKTRUM: AN' : 'VOLLSPEKTRUM: AUS'}
                </button>
              </div>
            </div>

            <DjSpurMixer
              intensity={snapshot.decks[snapshot.focusedDeckId].intensity}
              drive={snapshot.decks[snapshot.focusedDeckId].drive}
              grooveStyle={snapshot.decks[snapshot.focusedDeckId].grooveStyle}
              resolvedGroove={snapshot.decks[snapshot.focusedDeckId].resolvedGroove}
              laneMixer={snapshot.decks[snapshot.focusedDeckId].laneMixer}
              laneActive={snapshot.decks[snapshot.focusedDeckId].laneActive}
              currentSequence={
                appMode === 'jam'
                  ? snapshot.decks[snapshot.focusedDeckId].toneSequence
                  : activeSequence
              }
              activeStepIndex={snapshot.decks[snapshot.focusedDeckId].activeStepIndex}
              isPlaying={snapshot.decks[snapshot.focusedDeckId].isPlaying}
              onChangeIntensity={handleChangeIntensity}
              onChangeDrive={handleChangeDrive}
              onChangeGrooveStyle={handleChangeGrooveStyle}
              onChangeLane={handleChangeLane}
            />

            <ToneMatrix30
              activeToneId={snapshot.decks[snapshot.focusedDeckId].activeToneId ?? null}
              activeStepIndex={snapshot.decks[snapshot.focusedDeckId].activeStepIndex}
              currentSequence={
                appMode === 'jam'
                  ? snapshot.decks[snapshot.focusedDeckId].toneSequence
                  : activeSequence
              }
              isPlaying={snapshot.decks[snapshot.focusedDeckId].isPlaying}
              onPreviewTone={handlePreviewTone}
              onSelectPreset={handleSelectPreset}
              onToggleStepTone={handleToggleStepTone}
              onUpdateFullSequence={handleUpdateFullSequence}
            />

            {appMode !== 'produce' && (
              <>
                <div className="border-t border-[#242422]">
                  <DropZoneUploader
                    activeChannelName={activeChannel.name}
                    defaultBpm={activeBpm}
                    persistedTrackCount={totalPersistedTracks}
                    onFilesAccepted={handleFilesAccepted}
                    onClearPersisted={handleClearPersisted}
                  />
                </div>
                <section
                  aria-label="Universal-Signal-Studio"
                  className="border-t border-[#242422] grid grid-cols-1 lg:grid-cols-12 bg-[#0A0A0A]"
                >
                  <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#242422]">
                    <UniversalInputSynthesizer
                      channels={manifest.channels}
                      activeChannelId={activeChannel.id}
                      isSynthesizing={isSynthesizing}
                      error={synthError}
                      onSynthesize={handleSynthesize}
                      onImportJson={handleImportJson}
                    />
                  </div>
                  <div className="lg:col-span-7">
                    <UniversalItemInspector
                      items={universalItems}
                      selectedItemId={selectedUniversalItemId}
                      channels={manifest.channels}
                      onSelectItem={setSelectedUniversalItemId}
                      onLoadIntoDeck={(item) => handleLoadUniversalItemIntoDeck(item)}
                      onApplySequenceToMatrix={handleApplySequenceToMatrix}
                      onTriggerCue={(text) => triggerCueAnnouncement(text, true)}
                      onDeleteItem={handleDeleteUniversalItem}
                    />
                  </div>
                </section>
              </>
            )}
          </section>
        )}

        <footer className="border-t border-[#242422] px-4 py-3 bg-[#0A0A0A] flex flex-wrap items-center justify-between gap-2 text-xs text-[#787872]">
          <div className="flex items-center gap-2">
            <span>{manifest.stationTagline ?? '30-TON-BANK · T01–T30 · NO VOICE BY DEFAULT'}</span>
            <span aria-hidden="true">·</span>
            <span>Dual-Deck DJ Engine</span>
            <span aria-hidden="true">·</span>
            <span>LocalStorage aktiv</span>
          </div>
          <span>HerrQünstla // QuWantenMATThE</span>
        </footer>
      </main>
    </div>
  );
}
