import React, { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import {
  VoiceSettings,
  DEFAULT_VOICE_SETTINGS,
  listVoices,
  loadVoiceSettings,
  saveVoiceSettings,
  speakStationCue,
  isSpeechSupported,
} from '../utils/speechCue';

const LANGS: { id: string; label: string }[] = [
  { id: 'de-DE', label: 'Deutsch' },
  { id: 'bs-BA', label: 'Bosanski' },
  { id: 'hr-HR', label: 'Hrvatski' },
  { id: 'en-US', label: 'English' },
];

export default function VoiceSettingsPanel() {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<VoiceSettings>(() => loadVoiceSettings());
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const supported = isSpeechSupported();

  useEffect(() => {
    if (!supported) return;
    const refresh = () => setVoices(listVoices());
    refresh();
    window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', refresh);
  }, [supported]);

  const update = (patch: Partial<VoiceSettings>) => setSettings(saveVoiceSettings({ ...settings, ...patch }));
  const langVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(settings.lang.slice(0, 2).toLowerCase()));

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={!supported}
        aria-expanded={open}
        aria-label="Gerätestimme einstellen"
        className="ml-2 inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border border-[#2C2C2A] bg-[#111110] text-[#F4F4F0] hover:border-[#F4F4F0] disabled:opacity-40"
      >
        <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
        <span>GERÄT</span>
      </button>
      {open && (
        <div className="absolute left-2 sm:left-auto sm:right-0 mt-2 w-60 sm:w-80 z-50 border border-[#2C2C2A] bg-[#0A0A0A] p-4 text-xs text-[#F4F4F0] space-y-3 shadow-xl">
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5" checked={settings.deviceVoice}
              onChange={(e) => update({ deviceVoice: e.target.checked })} />
            <span>Gerätestimme zuschalten. Ohne Haken bleiben Ansagen ohne Aufnahme reiner Text.</span>
          </label>
          <label className="block">
            <span className="text-[#787872]">Sprache</span>
            <select className="mt-1 w-full bg-[#111110] border border-[#2C2C2A] p-1.5" value={settings.lang}
              onChange={(e) => update({ lang: e.target.value, voiceURI: null })}>
              {LANGS.map((l) => <option key={l.id} value={l.id}>{l.label} ({l.id})</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-[#787872]">Stimme ({langVoices.length} verfügbar)</span>
            <select className="mt-1 w-full bg-[#111110] border border-[#2C2C2A] p-1.5" value={settings.voiceURI || ''}
              onChange={(e) => update({ voiceURI: e.target.value || null })}>
              <option value="">Automatisch (natürlichste)</option>
              {langVoices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}
            </select>
          </label>
          {([
            ['rate', 'Tempo', 0.5, 1.6, 0.02],
            ['pitch', 'Tonhöhe', 0.5, 1.5, 0.02],
            ['volume', 'Lautstärke', 0, 1, 0.05],
          ] as const).map(([key, label, min, max, step]) => (
            <label key={key} className="block">
              <span className="text-[#787872]">{label}: {settings[key].toFixed(2)}</span>
              <input type="range" min={min} max={max} step={step} value={settings[key]} className="w-full"
                onChange={(e) => update({ [key]: Number(e.target.value) } as Partial<VoiceSettings>)} />
            </label>
          ))}
          <div className="flex gap-2">
            <button type="button" className="flex-1 border border-[#F4F4F0] px-2 py-1.5"
              onClick={() => speakStationCue('So klingt die Stimme deines Geräts.', undefined, { deviceVoice: true })}>
              Gerätestimme hören
            </button>
            <button type="button" className="border border-[#2C2C2A] px-2 py-1.5"
              onClick={() => setSettings(saveVoiceSettings({ ...DEFAULT_VOICE_SETTINGS }))}>
              Zurücksetzen
            </button>
          </div>
          <p className="text-[#787872]">Klingt es blechern? Im System eine „Premium“- bzw. „Enhanced“-Stimme laden (macOS: Bedienungshilfen → Gesprochene Inhalte → Systemstimme verwalten); sie erscheint dann hier.</p>
        </div>
      )}
    </div>
  );
}
