import React, { useState } from 'react';
import { Check, Copy, Play, Sliders, Trash2, Volume2 } from 'lucide-react';
import type { RadioChannel, UniversalRadioItem } from '../types/radio';
import { resolveChannelForId } from '../utils/universalItemHelpers';

interface UniversalItemInspectorProps {
  items: UniversalRadioItem[];
  selectedItemId: string | null;
  channels: RadioChannel[];
  onSelectItem: (id: string) => void;
  onLoadIntoDeck: (item: UniversalRadioItem) => void;
  onApplySequenceToMatrix: (item: UniversalRadioItem) => void;
  onTriggerCue: (cueText: string) => void;
  onDeleteItem: (id: string) => void;
}

const KIND_LABELS: Record<UniversalRadioItem['source']['kind'], string> = {
  photo: 'FOTO',
  url: 'URL',
  notebook: 'NOTEBOOK',
  topic: 'THEMA',
};

const LYRIC_MODE_LABELS: Record<UniversalRadioItem['lyricsPack']['mode'], string> = {
  off: 'OFF (PUR)',
  cues: 'FUNK-CUES',
  'kuno-lyrics': 'KUNO-LYRICS',
};

export const UniversalItemInspector: React.FC<UniversalItemInspectorProps> = ({
  items,
  selectedItemId,
  channels,
  onSelectItem,
  onLoadIntoDeck,
  onApplySequenceToMatrix,
  onTriggerCue,
  onDeleteItem,
}) => {
  const [copiedField, setCopiedField] = useState<'prompt' | 'lyrics' | 'json' | null>(null);

  const selectedItem =
    items.find((it) => it.id === selectedItemId) ?? items[0] ?? null;

  const copyText = async (text: string, field: 'prompt' | 'lyrics' | 'json') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const channelInfo = selectedItem
    ? resolveChannelForId(channels, selectedItem.soundSpec.channelId)
    : null;

  return (
    <section aria-label="Universal-Signal-Analyse" className="bg-[#0A0A0A] flex flex-col">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#242422] bg-[#111110]">
        <h2 className="text-xs font-semibold tracking-wider text-[#F4F4F0]">
          Signal-Analyse & Kuno-Export
        </h2>
        <span className="text-xs text-[#787872]">
          {items.length} {items.length === 1 ? 'Eintrag' : 'Einträge'}
        </span>
      </div>

      {!selectedItem ? (
        <div className="p-6 flex-1 flex flex-col justify-center text-left space-y-3 bg-[#0A0A0A]">
          <p className="text-xs font-semibold text-[#A8A8A0]">
            Keine synthetisierten Signale im Speicher
          </p>
          <p className="text-xs text-[#787872] leading-relaxed max-w-xl">
            Speise links ein Foto, eine URL, ein Notebook oder ein Stichwort ein. Das Terminal extrahiert die rohe Essenz, ordnet Frequenz, BPM, eine 16er-Kette aus T01–T30 sowie Schnittkante zu und erzeugt je nach Modus Funk-Cues oder Kuno-Lyrics samt Generator-Prompt.
          </p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col divide-y divide-[#242422]">
          {/* Archive Switcher when > 1 item */}
          {items.length > 1 && (
            <div className="px-4 py-2 bg-[#0D0D0C] flex items-center gap-1.5 overflow-x-auto">
              {items.map((item) => {
                const isSelected = item.id === selectedItem.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectItem(item.id)}
                    className={`px-2.5 py-1 text-[11px] border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-[#F4F4F0] border-[#F4F4F0] text-[#0A0A0A] font-semibold'
                        : 'bg-[#111110] border-[#2C2C2A] text-[#A8A8A0] hover:border-[#F4F4F0] hover:text-[#F4F4F0]'
                    }`}
                  >
                    {KIND_LABELS[item.source.kind]} · {item.source.ref.slice(0, 24)}
                    {item.source.ref.length > 24 ? '…' : ''}
                  </button>
                );
              })}
            </div>
          )}

          {/* Header & Primary Deck Actions */}
          <div className="p-4 bg-[#0D0D0C] flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#A8A8A0]">
                <span className="font-semibold text-[#E13B22]">
                  {KIND_LABELS[selectedItem.source.kind]}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-[#F4F4F0] font-medium break-all">
                  {selectedItem.source.ref}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#787872]">
                <span>
                  {channelInfo
                    ? `${channelInfo.band} ${channelInfo.frequency} ${channelInfo.name}`
                    : selectedItem.soundSpec.channelId}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-[#F4F4F0] font-semibold">
                  {selectedItem.soundSpec.bpm} BPM
                </span>
                <span aria-hidden="true">·</span>
                <span>{LYRIC_MODE_LABELS[selectedItem.lyricsPack.mode]}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onLoadIntoDeck(selectedItem)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#F4F4F0] text-[#0A0A0A] hover:bg-[#dcdcda] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Auf Deck abspielen</span>
              </button>
              <button
                type="button"
                onClick={() => onApplySequenceToMatrix(selectedItem)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-[#2C2C2A] bg-[#111110] text-[#F4F4F0] hover:border-[#F4F4F0] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sliders className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Auf Matrix</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void copyText(JSON.stringify(selectedItem, null, 2), 'json')
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#2C2C2A] bg-[#111110] text-[#A8A8A0] hover:text-[#F4F4F0] hover:border-[#F4F4F0] transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedField === 'json' ? (
                  <Check className="w-3.5 h-3.5 text-[#E13B22]" strokeWidth={2} />
                ) : (
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                )}
                <span>{copiedField === 'json' ? 'JSON kopiert' : 'JSON'}</span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteItem(selectedItem.id)}
                title="Eintrag entfernen"
                aria-label="Eintrag entfernen"
                className="p-1.5 border border-[#2C2C2A] bg-[#111110] text-[#787872] hover:text-[#E13B22] hover:border-[#E13B22] transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* Essence & Cut Edge */}
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-[#0A0A0A]">
            <div>
              <h3 className="text-[11px] font-semibold tracking-wider text-[#787872] mb-1.5">
                Extrahierte Essenz
              </h3>
              <p className="text-xs text-[#F4F4F0] leading-relaxed">
                {selectedItem.source.extractedEssence}
              </p>
            </div>

            <div>
              <h3 className="text-[11px] font-semibold tracking-wider text-[#787872] mb-1.5">
                Schnittkante / Bruch
              </h3>
              <p className="text-xs text-[#D98218] leading-relaxed">
                {selectedItem.soundSpec.cutEdgeNote}
              </p>
            </div>
          </div>

          {/* Style Tags & 16-Step Tone Sequence */}
          <div className="p-4 space-y-3 bg-[#0A0A0A]">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
              <span className="text-[11px] font-semibold tracking-wider text-[#787872] mr-1">
                Style-Tags:
              </span>
              {selectedItem.soundSpec.styleTags.map((tag, idx) => (
                <React.Fragment key={`${tag}-${idx}`}>
                  {idx > 0 && (
                    <span className="text-[#52524E]" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <span className="text-[#F4F4F0]">{tag}</span>
                </React.Fragment>
              ))}
            </div>

            <div>
              <span className="block text-[11px] font-semibold tracking-wider text-[#787872] mb-1.5">
                16er-Kette (T01–T30 / — = Pause)
              </span>
              <div className="grid grid-cols-8 sm:grid-cols-16 gap-1">
                {selectedItem.soundSpec.toneSequence.map((toneId, idx) => (
                  <div
                    key={idx}
                    className={`py-1 text-[10px] font-semibold text-center border ${
                      toneId !== null
                        ? 'border-[#2C2C2A] bg-[#141412] text-[#F4F4F0]'
                        : 'border-[#1E1E1C] bg-[#0A0A0A] text-[#52524E]'
                    }`}
                  >
                    {toneId !== null ? `T${String(toneId).padStart(2, '0')}` : '—'}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Lyrics Pack: Cues, Structured Lyrics, Generator Prompt */}
          <div className="p-4 space-y-3 bg-[#0D0D0C]">
            {selectedItem.lyricsPack.cues.length > 0 && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[11px] font-semibold tracking-wider text-[#787872]">
                    Funk-Marks (Klick = Station-Cue feuern)
                  </span>
                  <span className="text-[11px] text-[#787872]">
                    Voice: {selectedItem.lyricsPack.voiceEnabled ? 'ON' : 'OFF'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedItem.lyricsPack.cues.map((cue, idx) => (
                    <button
                      key={`${cue}-${idx}`}
                      type="button"
                      onClick={() => onTriggerCue(cue)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border border-[#2C2C2A] bg-[#111110] text-[#F4F4F0] hover:border-[#E13B22] hover:text-[#E13B22] transition-colors cursor-pointer text-left"
                    >
                      <Volume2 className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                      <span>{cue}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedItem.lyricsPack.structuredLyrics?.trim() && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[11px] font-semibold tracking-wider text-[#787872]">
                    Kuno-Lyrics
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        selectedItem.lyricsPack.structuredLyrics ?? '',
                        'lyrics'
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-[#A8A8A0] hover:text-[#F4F4F0] cursor-pointer"
                  >
                    {copiedField === 'lyrics' ? (
                      <Check className="w-3 h-3 text-[#E13B22]" strokeWidth={2} />
                    ) : (
                      <Copy className="w-3 h-3" strokeWidth={1.75} />
                    )}
                    <span>{copiedField === 'lyrics' ? 'Kopiert' : 'Lyrics kopieren'}</span>
                  </button>
                </div>
                <pre className="p-3 text-xs text-[#F4F4F0] bg-[#0A0A0A] border border-[#242422] whitespace-pre-wrap leading-relaxed max-h-52 overflow-y-auto font-mono">
                  {selectedItem.lyricsPack.structuredLyrics}
                </pre>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-[11px] font-semibold tracking-wider text-[#787872]">
                  Generator-Prompt (Kuno / Suno / Audio-Tools)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(selectedItem.lyricsPack.generatorPrompt, 'prompt')
                  }
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] border border-[#2C2C2A] bg-[#111110] text-[#F4F4F0] hover:border-[#F4F4F0] cursor-pointer"
                >
                  {copiedField === 'prompt' ? (
                    <Check className="w-3 h-3 text-[#E13B22]" strokeWidth={2} />
                  ) : (
                    <Copy className="w-3 h-3" strokeWidth={1.75} />
                  )}
                  <span>{copiedField === 'prompt' ? 'Kopiert' : 'Prompt kopieren'}</span>
                </button>
              </div>
              <p className="p-2.5 text-xs text-[#A8A8A0] bg-[#0A0A0A] border border-[#242422] leading-relaxed">
                {selectedItem.lyricsPack.generatorPrompt}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
