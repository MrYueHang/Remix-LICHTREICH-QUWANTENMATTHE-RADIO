import React, { useRef, useState } from 'react';
import {
  Braces,
  FileText,
  Globe,
  Hash,
  Image as ImageIcon,
  Loader2,
  Radio,
  X,
} from 'lucide-react';
import type {
  InputSourceKind,
  LyricMode,
  RadioChannel,
  UniversalRadioItem,
} from '../types/radio';
import {
  DEFAULT_SEED_UNIVERSAL_ITEMS,
  parseAndNormalizeUniversalItemJson,
} from '../utils/universalItemHelpers';

export interface SynthesizeRequestPayload {
  kind: InputSourceKind;
  ref: string;
  content: string;
  lyricMode: LyricMode;
  voiceEnabled: boolean;
  preferredChannelId: string;
  styleExpansion?: string[];
  imageBase64?: string;
  imageMimeType?: string;
  imageDataUrl?: string;
}

type InputTabMode = InputSourceKind | 'json';

interface UniversalInputSynthesizerProps {
  channels: RadioChannel[];
  activeChannelId: string;
  isSynthesizing: boolean;
  error: string | null;
  onSynthesize: (payload: SynthesizeRequestPayload) => Promise<void>;
  onImportJson: (item: UniversalRadioItem) => void;
}

const SOURCE_TABS: { kind: InputTabMode; label: string; icon: React.ReactNode }[] = [
  { kind: 'photo', label: 'Foto', icon: <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} /> },
  { kind: 'url', label: 'URL', icon: <Globe className="w-3.5 h-3.5" strokeWidth={1.75} /> },
  { kind: 'notebook', label: 'Notiz', icon: <FileText className="w-3.5 h-3.5" strokeWidth={1.75} /> },
  { kind: 'topic', label: 'Thema', icon: <Hash className="w-3.5 h-3.5" strokeWidth={1.75} /> },
  { kind: 'json', label: 'JSON', icon: <Braces className="w-3.5 h-3.5" strokeWidth={1.75} /> },
];

const LYRIC_MODES: { mode: LyricMode; label: string }[] = [
  { mode: 'off', label: 'Off (Pur)' },
  { mode: 'cues', label: 'Funk-Cues' },
  { mode: 'kuno-lyrics', label: 'Kuno-Lyrics' },
];

const STIL_EXPANSION_OPTIONS: { id: string; label: string; tag: string }[] = [
  { id: 'industrial', label: '+ Industrial', tag: 'industrial' },
  { id: 'triphop-hiphop', label: '+ Trip-Hop / Hip-Hop', tag: 'trip-hop, hip-hop' },
  { id: 'techno', label: '+ Berlin Techno', tag: 'dry berlin techno' },
  { id: 'ska', label: '+ Ska-Bruch', tag: 'ska-offbeat bruch' },
  { id: 'steigerung', label: '+ Gesteigert / Voll', tag: 'gesteigert voller, 4-spur druck' },
];

function extractNotebookText(filename: string, rawText: string): string {
  if (filename.toLowerCase().endsWith('.ipynb')) {
    try {
      const nb = JSON.parse(rawText) as {
        cells?: Array<{ cell_type?: string; source?: string[] | string }>;
      };
      if (Array.isArray(nb.cells)) {
        return nb.cells
          .map((cell) => {
            const src = Array.isArray(cell.source) ? cell.source.join('') : String(cell.source ?? '');
            return `[${cell.cell_type ?? 'cell'}]\n${src}`;
          })
          .join('\n\n')
          .slice(0, 12000);
      }
    } catch {
      return rawText.slice(0, 12000);
    }
  }
  return rawText.slice(0, 12000);
}

async function readImageFileForApi(file: File): Promise<{
  base64: string;
  mimeType: string;
  dataUrl: string;
}> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Bild konnte nicht gelesen werden'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Bilddekodierung fehlgeschlagen'));
    el.src = rawDataUrl;
  });

  const maxDim = 960;
  let targetW = img.naturalWidth || 960;
  let targetH = img.naturalHeight || 960;
  let finalDataUrl = rawDataUrl;

  if (targetW > maxDim || targetH > maxDim || rawDataUrl.length > 350_000) {
    const scale = Math.min(1, maxDim / Math.max(targetW, targetH));
    targetW = Math.max(1, Math.round(targetW * scale));
    targetH = Math.max(1, Math.round(targetH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, targetW, targetH);
      finalDataUrl = canvas.toDataURL('image/jpeg', 0.82);
    }
  }

  const commaIdx = finalDataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Ungültige Bilddaten');
  }
  const header = finalDataUrl.slice(0, commaIdx);
  const mimeMatch = header.match(/data:([^;]+);base64/);
  const mimeType = mimeMatch?.[1] || file.type || 'image/jpeg';
  const base64 = finalDataUrl.slice(commaIdx + 1);
  return { base64, mimeType, dataUrl: finalDataUrl };
}

export const UniversalInputSynthesizer: React.FC<UniversalInputSynthesizerProps> = ({
  channels,
  activeChannelId,
  isSynthesizing,
  error,
  onSynthesize,
  onImportJson,
}) => {
  const [kind, setKind] = useState<InputTabMode>('topic');
  const [lyricMode, setLyricMode] = useState<LyricMode>('cues');
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(false);
  const [preferredChannelId, setPreferredChannelId] = useState<string>('auto');
  const [selectedExpansions, setSelectedExpansions] = useState<string[]>([]);

  const [urlInput, setUrlInput] = useState<string>('');
  const [topicRef, setTopicRef] = useState<string>('');
  const [notebookRef, setNotebookRef] = useState<string>('');
  const [notesContent, setNotesContent] = useState<string>('');
  const [jsonInput, setJsonInput] = useState<string>('');

  const [photoName, setPhotoName] = useState<string>('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [photoBase64, setPhotoBase64] = useState<string>('');
  const [photoMimeType, setPhotoMimeType] = useState<string>('');
  const [localValidationError, setLocalValidationError] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const notebookInputRef = useRef<HTMLInputElement | null>(null);

  const handlePhotoFile = async (file: File | undefined) => {
    if (!file) return;
    setLocalValidationError(null);
    if (!file.type.startsWith('image/')) {
      setLocalValidationError('Bitte eine gültige Bilddatei (JPG, PNG, WEBP, GIF) wählen.');
      return;
    }
    try {
      const parsed = await readImageFileForApi(file);
      setPhotoName(file.name);
      setPhotoDataUrl(parsed.dataUrl);
      setPhotoBase64(parsed.base64);
      setPhotoMimeType(parsed.mimeType);
    } catch {
      setLocalValidationError('Bilddatei konnte nicht eingelesen werden.');
    }
  };

  const handleNotebookFile = async (file: File | undefined) => {
    if (!file) return;
    setLocalValidationError(null);
    try {
      const rawText = await file.text();
      setNotebookRef(file.name);
      setNotesContent(extractNotebookText(file.name, rawText));
    } catch {
      setLocalValidationError('Notebook-Datei konnte nicht gelesen werden.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalValidationError(null);

    if (kind === 'json') {
      if (!jsonInput.trim()) {
        setLocalValidationError('Bitte ein UniversalRadioItem-JSON einfügen.');
        return;
      }
      try {
        const parsedItem = parseAndNormalizeUniversalItemJson(jsonInput);
        onImportJson(parsedItem);
      } catch (err) {
        setLocalValidationError(
          err instanceof Error ? err.message : 'JSON konnte nicht eingelesen werden.'
        );
      }
      return;
    }

    let ref = '';
    const content = notesContent.trim();

    if (kind === 'photo') {
      if (!photoBase64 || !photoMimeType) {
        setLocalValidationError('Bitte zuerst ein Foto ablegen oder auswählen.');
        return;
      }
      ref = photoName || 'studio-foto.jpg';
    } else if (kind === 'url') {
      ref = urlInput.trim();
      if (!ref) {
        setLocalValidationError('Bitte eine http(s)-URL eingeben.');
        return;
      }
    } else if (kind === 'notebook') {
      ref = notebookRef.trim() || 'Notebook-Einspeisung';
      if (!content) {
        setLocalValidationError('Bitte Notebook-Inhalt einfügen oder eine .md/.txt/.ipynb-Datei laden.');
        return;
      }
    } else {
      ref = topicRef.trim();
      if (!ref) {
        setLocalValidationError('Bitte ein Thema oder Stichwort eingeben.');
        return;
      }
    }

    const expandedTags = STIL_EXPANSION_OPTIONS.filter((opt) =>
      selectedExpansions.includes(opt.id)
    ).map((opt) => opt.tag);

    await onSynthesize({
      kind,
      ref,
      content,
      lyricMode,
      voiceEnabled: lyricMode === 'off' ? false : voiceEnabled,
      preferredChannelId,
      styleExpansion: expandedTags,
      ...(kind === 'photo'
        ? {
            imageBase64: photoBase64,
            imageMimeType: photoMimeType,
            imageDataUrl: photoDataUrl,
          }
        : {}),
    });
  };

  const displayError = localValidationError || error;

  return (
    <section aria-label="Universal-Eingang" className="bg-[#0A0A0A] flex flex-col">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#242422] bg-[#111110]">
        <h2 className="text-xs font-semibold tracking-wider text-[#F4F4F0]">
          Universal-Eingang
        </h2>
        <span className="text-xs text-[#787872]">Foto · URL · Notiz · Thema · JSON</span>
      </div>

      <form onSubmit={handleSubmit} className="p-4 space-y-4">
        {/* Source Kind Segmented Tabs */}
        <div>
          <span className="block text-[11px] font-semibold text-[#A8A8A0] mb-1.5">
            Quelle
          </span>
          <div className="grid grid-cols-5 border border-[#2C2C2A] bg-[#111110] divide-x divide-[#2C2C2A]">
            {SOURCE_TABS.map((tab) => {
              const active = kind === tab.kind;
              return (
                <button
                  key={tab.kind}
                  type="button"
                  onClick={() => {
                    setKind(tab.kind);
                    setLocalValidationError(null);
                  }}
                  aria-pressed={active}
                  className={`inline-flex items-center justify-center gap-1 px-1.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#F4F4F0] text-[#0A0A0A]'
                      : 'bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0] hover:bg-[#191917]'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Dynamic Source Input */}
        {kind === 'photo' && (
          <div className="space-y-2">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                void handlePhotoFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {photoDataUrl ? (
              <div className="flex items-center gap-3 p-2.5 border border-[#2C2C2A] bg-[#111110]">
                <img
                  src={photoDataUrl}
                  alt={photoName || 'Ausgewähltes Foto'}
                  className="w-16 h-16 object-cover border border-[#242422] shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[#F4F4F0] truncate">
                    {photoName}
                  </p>
                  <p className="text-[11px] text-[#787872] mt-0.5">
                    Wird visuell analysiert und als Cover übernommen
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPhotoName('');
                    setPhotoDataUrl('');
                    setPhotoBase64('');
                    setPhotoMimeType('');
                  }}
                  aria-label="Foto entfernen"
                  className="p-1.5 text-[#787872] hover:text-[#E13B22] cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            ) : (
              <div
                role="button"
                tabIndex={0}
                onClick={() => photoInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    photoInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  void handlePhotoFile(e.dataTransfer.files?.[0]);
                }}
                className="border border-dashed border-[#3A3A36] bg-[#111110] px-4 py-5 text-center hover:border-[#F4F4F0] transition-colors cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 mx-auto mb-1.5 text-[#A8A8A0]" strokeWidth={1.75} />
                <p className="text-xs font-medium text-[#F4F4F0]">
                  Foto ablegen oder auswählen
                </p>
                <p className="text-[11px] text-[#787872] mt-1">
                  JPG, PNG, WEBP · Visuelle Extraktion in Kanal & 30-Ton-Raster
                </p>
              </div>
            )}
            <input
              type="text"
              value={notesContent}
              onChange={(e) => setNotesContent(e.target.value)}
              placeholder="Optional: Fokus oder Kontext zum Foto…"
              className="w-full px-3 py-2 text-xs bg-[#111110] border border-[#2C2C2A] text-[#F4F4F0] placeholder:text-[#52524E] focus:outline-none focus:border-[#F4F4F0]"
            />
          </div>
        )}

        {kind === 'url' && (
          <div className="space-y-2">
            <div>
              <label htmlFor="universal-url-input" className="block text-[11px] text-[#787872] mb-1">
                Ziel-URL (SoundCloud, Web-Zine, Artikel — Tracking-Params werden bereinigt)
              </label>
              <input
                id="universal-url-input"
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://soundcloud.com/... oder https://..."
                className="w-full px-3 py-2 text-xs bg-[#111110] border border-[#2C2C2A] text-[#F4F4F0] placeholder:text-[#52524E] focus:outline-none focus:border-[#F4F4F0]"
              />
            </div>
            <input
              type="text"
              value={notesContent}
              onChange={(e) => setNotesContent(e.target.value)}
              placeholder="Optional: Stil-Richtung / Schnittkante vorgeben (z. B. Industrial + Trip-Hop)…"
              className="w-full px-3 py-2 text-xs bg-[#111110] border border-[#2C2C2A] text-[#F4F4F0] placeholder:text-[#52524E] focus:outline-none focus:border-[#F4F4F0]"
            />
          </div>
        )}

        {kind === 'notebook' && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={notebookRef}
                onChange={(e) => setNotebookRef(e.target.value)}
                placeholder="Notebook-Titel oder Dateiname"
                className="flex-1 px-3 py-2 text-xs bg-[#111110] border border-[#2C2C2A] text-[#F4F4F0] placeholder:text-[#52524E] focus:outline-none focus:border-[#F4F4F0]"
              />
              <input
                ref={notebookInputRef}
                type="file"
                accept=".md,.txt,.ipynb,.json"
                className="hidden"
                onChange={(e) => {
                  void handleNotebookFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => notebookInputRef.current?.click()}
                className="px-3 py-2 text-xs border border-[#2C2C2A] bg-[#111110] text-[#F4F4F0] hover:border-[#F4F4F0] cursor-pointer whitespace-nowrap shrink-0"
              >
                Datei laden
              </button>
            </div>
            <textarea
              rows={4}
              value={notesContent}
              onChange={(e) => setNotesContent(e.target.value)}
              placeholder="Notebook-Zellen, Markdown-Notizen oder Rohtext einfügen…"
              className="w-full px-3 py-2 text-xs bg-[#111110] border border-[#2C2C2A] text-[#F4F4F0] placeholder:text-[#52524E] focus:outline-none focus:border-[#F4F4F0] resize-y"
            />
          </div>
        )}

        {kind === 'topic' && (
          <div className="space-y-2">
            <div>
              <label htmlFor="universal-topic-input" className="block text-[11px] text-[#787872] mb-1">
                Stichwort / These / Signal-Thema
              </label>
              <input
                id="universal-topic-input"
                type="text"
                value={topicRef}
                onChange={(e) => setTopicRef(e.target.value)}
                placeholder="z. B. Betonhalle 04 Uhr, Ostkreuz Schaltkasten, Nullpunktwelle"
                className="w-full px-3 py-2 text-xs bg-[#111110] border border-[#2C2C2A] text-[#F4F4F0] placeholder:text-[#52524E] focus:outline-none focus:border-[#F4F4F0]"
              />
            </div>
            <textarea
              rows={2}
              value={notesContent}
              onChange={(e) => setNotesContent(e.target.value)}
              placeholder="Optional: Kontrast, Material, Atmosphäre oder Bruch…"
              className="w-full px-3 py-2 text-xs bg-[#111110] border border-[#2C2C2A] text-[#F4F4F0] placeholder:text-[#52524E] focus:outline-none focus:border-[#F4F4F0] resize-y"
            />
          </div>
        )}

        {kind === 'json' && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="universal-json-input" className="text-[11px] text-[#787872]">
                UniversalRadioItem-JSON direkt einspeisen
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setJsonInput(JSON.stringify(DEFAULT_SEED_UNIVERSAL_ITEMS[0], null, 2));
                    setLocalValidationError(null);
                  }}
                  className="px-2 py-0.5 text-[11px] border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0] hover:border-[#F4F4F0] cursor-pointer whitespace-nowrap"
                >
                  See × Ind/HipHop
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setJsonInput(JSON.stringify(DEFAULT_SEED_UNIVERSAL_ITEMS[1], null, 2));
                    setLocalValidationError(null);
                  }}
                  className="px-2 py-0.5 text-[11px] border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0] hover:border-[#F4F4F0] cursor-pointer whitespace-nowrap"
                >
                  Jam am See
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setJsonInput(JSON.stringify(DEFAULT_SEED_UNIVERSAL_ITEMS[2], null, 2));
                    setLocalValidationError(null);
                  }}
                  className="px-2 py-0.5 text-[11px] border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0] hover:border-[#F4F4F0] cursor-pointer whitespace-nowrap"
                >
                  hit-me
                </button>
              </div>
            </div>
            <textarea
              id="universal-json-input"
              rows={6}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='{ "id": "qwm-...", "source": { ... }, "soundSpec": { ... }, "lyricsPack": { ... } }'
              className="w-full px-3 py-2 text-xs font-mono bg-[#111110] border border-[#2C2C2A] text-[#F4F4F0] placeholder:text-[#52524E] focus:outline-none focus:border-[#F4F4F0] resize-y"
            />
          </div>
        )}

        {/* Stil-Expansion + LyricMode + Channel Target (hidden in direct JSON mode) */}
        {kind !== 'json' && (
          <div className="space-y-3 pt-2 border-t border-[#1E1E1C]">
            <div>
              <span className="block text-[11px] font-semibold text-[#A8A8A0] mb-1.5">
                Stil-Expansion (4-Spur DJ-Tool Steuerung)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {STIL_EXPANSION_OPTIONS.map((opt) => {
                  const active = selectedExpansions.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setSelectedExpansions((prev) =>
                          prev.includes(opt.id)
                            ? prev.filter((id) => id !== opt.id)
                            : [...prev, opt.id]
                        )
                      }
                      aria-pressed={active}
                      className={`px-2 py-1 text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#D98218] border-[#D98218] text-[#0A0A0A]'
                          : 'bg-[#111110] border-[#2C2C2A] text-[#A8A8A0] hover:text-[#F4F4F0] hover:border-[#F4F4F0]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-[11px] font-semibold text-[#A8A8A0] mb-1.5">
                  Text / Lyric-Modus
                </span>
                <div className="grid grid-cols-3 border border-[#2C2C2A] bg-[#111110] divide-x divide-[#2C2C2A]">
                  {LYRIC_MODES.map((item) => {
                    const active = lyricMode === item.mode;
                    return (
                      <button
                        key={item.mode}
                        type="button"
                        onClick={() => setLyricMode(item.mode)}
                        aria-pressed={active}
                        className={`px-1.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#F4F4F0] text-[#0A0A0A]'
                            : 'bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="universal-channel-select"
                  className="block text-[11px] font-semibold text-[#A8A8A0] mb-1.5"
                >
                  Ziel-Kanal
                </label>
                <select
                  id="universal-channel-select"
                  value={preferredChannelId}
                  onChange={(e) => setPreferredChannelId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-[#111110] border border-[#2C2C2A] text-[#F4F4F0] focus:outline-none focus:border-[#F4F4F0]"
                >
                  <option value="auto">Auto (Frequenz wählen)</option>
                  <option value={activeChannelId}>
                    Aktiver Kanal ({channels.find((c) => c.id === activeChannelId)?.frequency ?? 'FM'})
                  </option>
                  {channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.band} {ch.frequency} — {ch.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Voice toggle + Submit */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {kind !== 'json' ? (
            <label
              className={`inline-flex items-center gap-2 text-xs select-none ${
                lyricMode === 'off'
                  ? 'text-[#52524E] cursor-not-allowed'
                  : 'text-[#A8A8A0] cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                disabled={lyricMode === 'off'}
                checked={lyricMode !== 'off' && voiceEnabled}
                onChange={(e) => setVoiceEnabled(e.target.checked)}
                className="accent-[#E13B22]"
              />
              <span>Voice-Cue bei Einspeisung</span>
            </label>
          ) : (
            <span className="text-[11px] text-[#787872]">
              Direkt-Import ohne API-Aufruf
            </span>
          )}

          <button
            type="submit"
            disabled={isSynthesizing}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold tracking-wider bg-[#E13B22] border border-[#E13B22] text-[#F4F4F0] hover:bg-[#c7321b] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSynthesizing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
                <span>Synthetisiere Signal…</span>
              </>
            ) : kind === 'json' ? (
              <>
                <Braces className="w-3.5 h-3.5" strokeWidth={2} />
                <span>JSON einspeisen</span>
              </>
            ) : (
              <>
                <Radio className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Signal synthetisieren</span>
              </>
            )}
          </button>
        </div>

        {displayError && (
          <p
            role="alert"
            className="p-2.5 text-xs border border-[#E13B22] bg-[#140A08] text-[#F4F4F0]"
          >
            {displayError}
          </p>
        )}
      </form>
    </section>
  );
};
