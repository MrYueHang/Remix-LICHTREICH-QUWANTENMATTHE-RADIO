import React from 'react';
import { Volume2 } from 'lucide-react';

interface StationCueTickerProps {
  cueText: string;
  cueKey: number;
  ttsEnabled: boolean;
  isSpeaking: boolean;
  speechSupported: boolean;
  onSpeakNow: () => void;
}

export const StationCueTicker: React.FC<StationCueTickerProps> = ({
  cueText,
  cueKey,
  ttsEnabled,
  isSpeaking,
  speechSupported,
  onSpeakNow,
}) => {
  return (
    <section
      aria-label="Station-ID Cue-Ticker"
      className="px-4 py-3.5 bg-[#111110] border-b border-[#242422]"
    >
      <div className="flex items-center justify-between gap-3 mb-1.5">
        <div className="flex items-center gap-2 text-xs text-[#787872]">
          <span className="font-semibold text-[#A8A8A0]">Station-ID / Cue</span>
          <span aria-hidden="true">·</span>
          <span>
            {isSpeaking
              ? 'Ansage aktiv'
              : ttsEnabled
              ? 'TTS-Ansage automatisch'
              : 'Nur Text-Ticker'}
          </span>
        </div>

        {speechSupported && (
          <button
            type="button"
            onClick={onSpeakNow}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-[#2C2C2A] bg-[#0A0A0A] text-[#F4F4F0] hover:bg-[#F4F4F0] hover:text-[#0A0A0A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Cue sprechen</span>
          </button>
        )}
      </div>

      <p
        key={cueKey}
        className="text-xs sm:text-sm text-[#F4F4F0] leading-relaxed"
      >
        <span className="text-[#E13B22] mr-2 font-semibold" aria-hidden="true">
          ■
        </span>
        {cueText}
      </p>
    </section>
  );
};
