export type PulseProfile = 'techno' | 'schnittkante' | 'triphop' | 'skabruch';

export type GrooveStyle =
  | 'auto'
  | 'techno'
  | 'industrial'
  | 'triphop'
  | 'hiphop'
  | 'skabruch';

export type SpurLaneId = 'core' | 'grid' | 'shear' | 'pulse';

export interface SpurLaneConfig {
  muted: boolean;
  level: number; // 0..1
}

export type SpurMixerState = Record<SpurLaneId, SpurLaneConfig>;

export type InputSourceKind = 'photo' | 'url' | 'notebook' | 'topic';
export type LyricMode = 'off' | 'cues' | 'kuno-lyrics';

export interface UniversalRadioItem {
  id: string;
  source: {
    kind: InputSourceKind;
    ref: string; // Dateiname, URL, Notebook-Titel oder Stichwort
    extractedEssence: string; // 1–2 harte Sätze, worum es wirklich geht
  };
  soundSpec: {
    channelId: string;
    bpm: number;
    styleTags: string[]; // z. B. ["dry berlin techno", "TR-909", "moog sub", "no pop vocals"]
    toneSequence: (number | null)[]; // 16er-Kette aus T01..T30 oder null für Pause
    cutEdgeNote: string; // Wo liegt der Bruch / die Schnittkante?
  };
  lyricsPack: {
    mode: LyricMode;
    voiceEnabled: boolean;
    cues: string[]; // ultrakurze Funk-Marks
    structuredLyrics?: string; // nur gefüllt bei mode === "kuno-lyrics"
    generatorPrompt: string; // kompakter Style-Prompt für Kuno/Suno/Audio-Tools
  };
}

export interface RadioTrack {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  durationSec: number;
  cover: string;
  audioUrl: string;
  toneSequence?: (number | null)[];
  cue?: string;
  isUploaded?: boolean;
  universalItem?: UniversalRadioItem;
  /** Stil-Hinweise aus dem Manifest (steuern den Groove: techno, hip-hop, trip-hop, ska). */
  styleTags?: string[];
  /** Melodie-Spur: 16 Halbtonschritte über melodyRoot (null = Pause). */
  melody?: (number | null)[];
  /** Grundton der Melodie in Hz. */
  melodyRoot?: number;
}

export interface RadioChannel {
  id: string;
  frequency: string;
  band: string;
  name: string;
  shortLabel: string;
  statusTag: string;
  vibe?: string;
  /** Mandant (Entität), dem der Kanal gehört, z. B. mrjuehang */
  mandant?: string;
  voiceEnabled?: boolean;
  pulseProfile: PulseProfile;
  toneSequence?: (number | null)[];
  stationCue: string;
  defaultCover: string;
  tracks: RadioTrack[];
}

export interface RadioManifest {
  stationTitle: string;
  stationTagline?: string;
  version: string;
  defaultCrossfadeSec: number;
  defaultChannel?: string;
  channels: RadioChannel[];
}

export type SignalSourceMode = 'idle' | 'audio' | 'synth-pulse';

export type AppMode = 'listen' | 'jam' | 'produce';

export type DeckId = 'A' | 'B';

export interface DeckEqState {
  low: number; // 0..1 (0.5 = 0 dB, 0 = kill -24dB, 1 = +6dB)
  mid: number; // 0..1
  high: number; // 0..1
  filter: number; // 0..1 (0.5 = bypass, <0.48 = LPF, >0.52 = HPF)
}

export type CrossfaderCurve = 'smooth' | 'cut';

export type TransitionStyle = 'blend' | 'bass-swap' | 'filter-drop';

export type TransitionBars = 2 | 4 | 8;

export interface DeckSnapshot {
  id: DeckId;
  isPlaying: boolean;
  isLoading: boolean;
  mode: SignalSourceMode;
  trackId: string | null;
  trackTitle: string;
  trackArtist: string;
  cover: string;
  bpm: number;
  nativeBpm: number;
  currentTimeSec: number;
  durationSec: number;
  cuePointSec: number;
  pflEnabled: boolean;
  volume: number; // 0..1 channel fader
  eq: DeckEqState;
  beatPhase: number; // 0..1 within beat
  barBeat: 1 | 2 | 3 | 4;
  activeToneLabel?: string;
  activeToneId?: number | null;
  activeStepIndex: number;
  toneSequence: (number | null)[];
  grooveStyle: GrooveStyle;
  resolvedGroove: Exclude<GrooveStyle, 'auto'>;
  intensity: 1 | 2 | 3 | 4;
  drive: number;
  laneMixer: SpurMixerState;
  laneActive: Record<SpurLaneId, boolean>;
}

export interface AutoTransitionSnapshot {
  active: boolean;
  fromDeck: DeckId;
  toDeck: DeckId;
  style: TransitionStyle;
  bars: TransitionBars;
  progress: number; // 0..1
  remainingBeats: number;
}

