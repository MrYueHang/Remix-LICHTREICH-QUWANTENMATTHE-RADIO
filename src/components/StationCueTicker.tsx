import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Volume2 } from 'lucide-react';
import { SENDERSTIMMEN } from '../data/senderstimmen';
import { senderZurAnsage } from '../utils/speechCue';
import {
  STIMM_ARTEN,
  aktuellerLauf,
  aufnahmeArt,
  beendeLauf,
  beiAenderung,
  stimmeVon,
  stimmenStand,
  waehleStimme,
  worteBis,
} from '../utils/stationVoices';

interface StationCueTickerProps {
  channelId: string;
  channelName: string;
  cueText: string;
  ttsEnabled: boolean;
  isSpeaking: boolean;
  onSpeakStation: () => void;
}

export const StationCueTicker: React.FC<StationCueTickerProps> = ({
  channelId,
  channelName,
  cueText,
  ttsEnabled,
  isSpeaking,
  onSpeakStation,
}) => {
  const stand = useSyncExternalStore(beiAenderung, stimmenStand);
  const [sichtbar, setSichtbar] = useState(Infinity);

  const stimme = SENDERSTIMMEN[channelId];
  const art = stimmeVon(channelId);
  const aufnahme = stimme?.aufnahmen[aufnahmeArt(art)];
  const istSenderansage = Boolean(stimme) && senderZurAnsage(cueText) === channelId;
  const worte = istSenderansage ? aufnahme.worte.map((w) => w[0]) : [cueText];

  // Schrift läuft mit der Aufnahme, ohne Ton im selben Tempo nach der Uhr.
  useEffect(() => {
    const lauf = aktuellerLauf();
    if (!lauf || !aufnahme || lauf.sender !== channelId || !istSenderansage) {
      setSichtbar(Infinity);
      return;
    }
    let bild = 0;
    const weiter = () => {
      const zeit = lauf.zeit();
      setSichtbar(worteBis(aufnahme.worte, zeit));
      if (zeit >= aufnahme.dauer) {
        if (aktuellerLauf() === lauf) beendeLauf();
        return;
      }
      bild = requestAnimationFrame(weiter);
    };
    weiter();
    return () => cancelAnimationFrame(bild);
  }, [stand, channelId, istSenderansage, aufnahme]);

  if (!stimme) {
    return (
      <section aria-label="Ansage" className="px-4 py-3.5 bg-[#111110] border-b border-[#242422] text-sm text-[#F4F4F0]">
        {cueText}
      </section>
    );
  }

  return (
    <section aria-label={`Ansage ${channelName}`} className="border-b border-[#242422]">
      <div
        className="px-4 sm:px-6 py-5 min-h-[11.5rem] sm:min-h-[12.5rem] flex flex-col justify-between gap-4"
        style={{ background: stimme.papier, color: stimme.tinte }}
      >
        <p
          lang={istSenderansage && art !== 'eigene' ? 'de' : undefined}
          className="leading-[1.18] max-w-[30ch] break-words"
          style={{
            fontFamily: `"${stimme.schrift}", cursive`,
            fontSize: `calc(${stimme.groesse} * clamp(1.35rem, 1.1rem + 1.2vw, 2rem))`,
          }}
        >
          {worte.map((wort, i) => (
            <React.Fragment key={i}>
              <span style={{ opacity: i < sichtbar ? 1 : 0.18 }}>{wort}</span>{' '}
            </React.Fragment>
          ))}
        </p>
        <div className="flex items-center justify-between gap-3 text-xs">
          <span>{isSpeaking ? 'Ansage läuft' : ttsEnabled ? 'Stimme an' : 'Stimme aus, Text läuft mit'}</span>
          <button
            type="button"
            onClick={onSpeakStation}
            className="inline-flex items-center gap-2 px-4 min-h-11 text-sm font-medium cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
            style={{ background: stimme.tinte, color: stimme.papier }}
          >
            <Volume2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Ansage hören</span>
          </button>
        </div>
      </div>

      <div
        role="group"
        aria-label={`Stimme für ${channelName}`}
        className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-px bg-[#242422]"
      >
        {STIMM_ARTEN.map((a) => (
          <button
            key={a.art}
            type="button"
            aria-pressed={a.art === art}
            onClick={() => {
              waehleStimme(channelId, a.art);
              onSpeakStation();
            }}
            className={`min-h-12 px-3 py-2 text-left text-xs font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#E13B22] ${
              a.art === art ? 'bg-[#F4F4F0] text-[#0A0A0A]' : 'bg-[#0A0A0A] text-[#F4F4F0] hover:bg-[#161614]'
            }`}
          >
            {a.name}
            {a.art === 'verfremdet' && <span className="block font-normal opacity-70">{stimme.verfremdung}</span>}
          </button>
        ))}
      </div>
      <p className="px-4 py-2 text-[11px] text-[#A8A8A0] bg-[#0A0A0A]">
        Natürlich, Verfremdet und Eigene Sprache: Stimmen von elevenlabs.io
      </p>
    </section>
  );
};
