// Stimme je Sender: sechs Arten zur Wahl, im Browser gemerkt. Der laufende Ansagetext
// teilt sich hier die Uhr mit der Aufnahme, damit Schrift und Ton zusammen laufen.
import { SENDERSTIMMEN, type AufnahmeArt } from '../data/senderstimmen.ts';

export type StimmArt = AufnahmeArt | 'geraet';

export const STIMM_ARTEN: { art: StimmArt; name: string }[] = [
  { art: 'natuerlich', name: 'Natürlich' },
  { art: 'verfremdet', name: 'Verfremdet' },
  { art: 'eigene', name: 'Eigene Sprache' },
  { art: 'schlicht', name: 'Schlicht' },
  { art: 'roboter', name: 'Roboter' },
  { art: 'geraet', name: 'Dein Gerät' },
];

const STORAGE_KEY = 'lichtreich-radio.sender-stimmen.v1';
let wahl: Record<string, StimmArt> | null = null;

export function normalizeStimmWahl(input: unknown): Record<string, StimmArt> {
  const clean: Record<string, StimmArt> = {};
  if (!input || typeof input !== 'object') return clean;
  for (const [sender, art] of Object.entries(input)) {
    if (Object.hasOwn(SENDERSTIMMEN, sender) && STIMM_ARTEN.some((a) => a.art === art)) {
      clean[sender] = art as StimmArt;
    }
  }
  return clean;
}

function ladeWahl(): Record<string, StimmArt> {
  if (wahl) return wahl;
  try {
    wahl = normalizeStimmWahl(JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'));
  } catch {
    wahl = {};
  }
  return wahl;
}

export const stimmeVon = (sender: string): StimmArt => ladeWahl()[sender] ?? 'natuerlich';

export function waehleStimme(sender: string, art: StimmArt): void {
  wahl = normalizeStimmWahl({ ...ladeWahl(), [sender]: art });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(wahl));
  } catch {
    // Speicher nicht verfügbar: Die Wahl gilt nur für diesen Besuch
  }
  melde();
}

// „Dein Gerät“ spricht den natürlichen Text, dafür gibt es keine eigene Datei.
export const aufnahmeArt = (art: StimmArt): AufnahmeArt => (art === 'geraet' ? 'natuerlich' : art);

export const aufnahmeUrl = (sender: string, art: AufnahmeArt): string => `/audio/stimme/${sender}-${art}.mp3`;

export const ansageText = (sender: string, art: StimmArt): string =>
  SENDERSTIMMEN[sender].aufnahmen[aufnahmeArt(art)].worte.map((w) => w[0]).join(' ');

// Wie viele Worte sind nach `sekunden` schon dran?
export const worteBis = (worte: [string, number][], sekunden: number): number =>
  worte.filter((w) => sekunden >= w[1]).length;

export interface AnsageLauf {
  sender: string;
  art: StimmArt;
  zeit: () => number;
}

let lauf: AnsageLauf | null = null;
let stand = 0;
const hoerer = new Set<() => void>();

function melde(): void {
  stand += 1;
  hoerer.forEach((h) => h());
}

export const aktuellerLauf = (): AnsageLauf | null => lauf;
export const stimmenStand = (): number => stand;
export function beiAenderung(h: () => void): () => void {
  hoerer.add(h);
  return () => {
    hoerer.delete(h);
  };
}

// Ohne `zeit` läuft der Text still nach der Uhr.
export function starteLauf(sender: string, art: StimmArt, zeit?: () => number): void {
  const start = Date.now();
  lauf = { sender, art, zeit: zeit ?? (() => (Date.now() - start) / 1000) };
  melde();
}

export function beendeLauf(): void {
  if (!lauf) return;
  lauf = null;
  melde();
}
