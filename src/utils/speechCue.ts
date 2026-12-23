// Sprach-Cues (Browser-TTS). Stimme, Tempo, Tonhöhe, Lautstärke und Sprache sind steuerbar
// und werden pro Browser gemerkt (localStorage, fehlertolerant).
import { SENDERSTIMMEN } from '../data/senderstimmen.ts';
import { ansageText, aufnahmeUrl, beendeLauf, starteLauf, stimmeVon } from './stationVoices.ts';

export interface VoiceSettings {
  voiceURI: string | null; // null = beste verfügbare Stimme der Sprache automatisch
  lang: string; // z. B. de-DE, bs-BA, en-US
  rate: number; // 0.5 … 1.6
  pitch: number; // 0.5 … 1.5
  volume: number; // 0 … 1
  // Ansagen ohne Aufnahme von der Gerätestimme sprechen lassen. Aus = nur Text, nie blechern.
  deviceVoice: boolean;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  voiceURI: null,
  lang: 'de-DE',
  rate: 0.96,
  pitch: 1.0,
  volume: 0.9,
  deviceVoice: false,
};

const STORAGE_KEY = 'lichtreich-radio.voice-settings.v1';

const clamp = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.min(max, Math.max(min, n));
};

export function normalizeVoiceSettings(input: Partial<VoiceSettings> | null | undefined): VoiceSettings {
  const s = input || {};
  return {
    voiceURI: typeof s.voiceURI === 'string' && s.voiceURI ? s.voiceURI : null,
    lang: typeof s.lang === 'string' && /^[a-z]{2}(-[A-Z]{2})?$/.test(s.lang) ? s.lang : DEFAULT_VOICE_SETTINGS.lang,
    rate: clamp(s.rate, 0.5, 1.6, DEFAULT_VOICE_SETTINGS.rate),
    pitch: clamp(s.pitch, 0.5, 1.5, DEFAULT_VOICE_SETTINGS.pitch),
    volume: clamp(s.volume, 0, 1, DEFAULT_VOICE_SETTINGS.volume),
    deviceVoice: s.deviceVoice === true,
  };
}

export function loadVoiceSettings(): VoiceSettings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    return normalizeVoiceSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_VOICE_SETTINGS };
  }
}

export function saveVoiceSettings(settings: VoiceSettings): VoiceSettings {
  const clean = normalizeVoiceSettings(settings);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Speicher nicht verfügbar (privates Fenster): Einstellung gilt nur für diese Sitzung
  }
  return clean;
}

export interface VoiceLike {
  voiceURI: string;
  name: string;
  lang: string;
  localService?: boolean;
}

// Natürlich klingende Stimmen zuerst: „Premium/Enhanced/Neural/Natural/Online“ und Google-Stimmen
// klingen deutlich weniger blechern als die Standard-Systemstimmen.
export function rankVoice(v: VoiceLike, lang: string): number {
  const l = v.lang.toLowerCase();
  const want = lang.toLowerCase();
  let score = 0;
  if (l === want) score += 100;
  else if (l.startsWith(want.slice(0, 2))) score += 60;
  else return -1;
  if (/premium|enhanced|neural|natural|online/i.test(v.name)) score += 30;
  if (/google/i.test(v.name)) score += 20;
  if (/compact|eloquence|espeak/i.test(v.name)) score -= 25;
  return score;
}

export function pickVoice<T extends VoiceLike>(voices: T[], settings: VoiceSettings): T | null {
  if (settings.voiceURI) {
    const exact = voices.find((v) => v.voiceURI === settings.voiceURI);
    if (exact) return exact;
  }
  const ranked = voices
    .map((v) => ({ v, s: rankVoice(v, settings.lang) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s);
  return ranked.length ? ranked[0].v : null;
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function listVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSupported()) return [];
  try {
    return window.speechSynthesis.getVoices();
  } catch {
    return [];
  }
}

export function stopStationCueSpeech(): void {
  beendeLauf();
  if (currentCueAudio) {
    try {
      currentCueAudio.pause();
    } catch {
      // ignorieren
    }
    currentCueAudio = null;
  }
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore synthesis cancel errors
  }
}

// Der Sender hat keine UKW-Frequenz: „FM 124.0“ oder „FM eins null eins Komma fünf“ wird nie gesprochen.
export function stripFrequency(text: string): string {
  return text
    .replace(/\bFM\s*\d{2,3}(?:[.,]\d)?\s*[—·:\-]?\s*/gi, '')
    .replace(/\bFM(?:\s+(?:null|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|komma))+[\s.,]*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Senderansagen haben Aufnahmen in mehreren Arten. Schlüssel = Ansagetext aus dem Manifest.
const senderAnsagen = new Map<string, string>();
const cueKey = (text: string) => stripFrequency(text).toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim();
export function registerSenderAnsage(text: string, sender: string): void {
  if (text && Object.hasOwn(SENDERSTIMMEN, sender)) senderAnsagen.set(cueKey(text), sender);
}
export function senderZurAnsage(text: string): string | undefined {
  return senderAnsagen.get(cueKey(text));
}
let currentCueAudio: HTMLAudioElement | null = null;

interface CueCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
}

// Stimme aus: Die Senderansage läuft nur als Schrift mit.
export function zeigeAnsageStumm(text: string): void {
  stopStationCueSpeech();
  const sender = senderZurAnsage(text);
  if (sender) starteLauf(sender, stimmeVon(sender));
}

export function speakStationCue(
  text: string,
  callbacks?: CueCallbacks,
  override?: Partial<VoiceSettings>
): void {
  text = stripFrequency(text);
  stopStationCueSpeech();
  const sender = senderZurAnsage(text);
  if (!sender) {
    speakWithBrowserVoice(text, callbacks, override);
    return;
  }

  const art = stimmeVon(sender);
  if (art === 'geraet') {
    starteLauf(sender, art);
    speakWithBrowserVoice(ansageText(sender, art), callbacks, { ...override, deviceVoice: true });
    return;
  }
  if (typeof Audio === 'undefined') {
    starteLauf(sender, art);
    callbacks?.onEnd?.();
    return;
  }

  const audio = new Audio(aufnahmeUrl(sender, art));
  currentCueAudio = audio;
  audio.volume = normalizeVoiceSettings({ ...loadVoiceSettings(), ...(override || {}) }).volume;
  starteLauf(sender, art, () => audio.currentTime);
  // Eine abgelöste Aufnahme darf die neue nicht mehr stören.
  const aktiv = () => currentCueAudio === audio;
  const stumm = () => {
    if (!aktiv()) return;
    currentCueAudio = null;
    starteLauf(sender, art);
    callbacks?.onEnd?.();
  };
  audio.onplay = () => {
    if (aktiv()) callbacks?.onStart?.();
  };
  audio.onended = () => {
    if (!aktiv()) return;
    currentCueAudio = null;
    beendeLauf();
    callbacks?.onEnd?.();
  };
  audio.onerror = stumm;
  void audio.play().catch(stumm);
}

function speakWithBrowserVoice(
  text: string,
  callbacks?: CueCallbacks,
  override?: Partial<VoiceSettings>
): void {
  if (!isSpeechSupported() || !text.trim()) {
    callbacks?.onEnd?.();
    return;
  }

  try {
    const settings = normalizeVoiceSettings({ ...loadVoiceSettings(), ...(override || {}) });
    if (!settings.deviceVoice) {
      // Keine Aufnahme und Gerätestimme nicht gewünscht: Die Ansage bleibt als Text stehen.
      callbacks?.onEnd?.();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(window.speechSynthesis.getVoices(), settings);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || settings.lang;
    utterance.rate = settings.rate;
    utterance.pitch = settings.pitch;
    utterance.volume = settings.volume;

    utterance.onstart = () => callbacks?.onStart?.();
    utterance.onend = () => callbacks?.onEnd?.();
    utterance.onerror = () => callbacks?.onEnd?.();

    window.speechSynthesis.speak(utterance);
  } catch {
    callbacks?.onEnd?.();
  }
}
