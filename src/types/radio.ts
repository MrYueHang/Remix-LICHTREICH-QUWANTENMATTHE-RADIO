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
}

export interface RadioChannel {
  id: string;
  frequency: string;
  band: string;
  name: string;
  shortLabel: string;
  statusTag: string;
  vibe?: string;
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
