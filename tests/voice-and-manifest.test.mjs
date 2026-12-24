import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeVoiceSettings, pickVoice, rankVoice, DEFAULT_VOICE_SETTINGS } from '../src/utils/speechCue.ts';

test('Stimm-Einstellungen werden begrenzt und repariert', () => {
  const s = normalizeVoiceSettings({ rate: 9, pitch: -1, volume: 2, lang: 'kaputt', voiceURI: '' });
  assert.equal(s.rate, 1.6); assert.equal(s.pitch, 0.5); assert.equal(s.volume, 1);
  assert.equal(s.lang, DEFAULT_VOICE_SETTINGS.lang); assert.equal(s.voiceURI, null);
});

test('natürliche Stimme schlägt Standardstimme, gewählte Stimme gewinnt immer', () => {
  const voices = [
    { voiceURI: 'a', name: 'Anna (Compact)', lang: 'de-DE' },
    { voiceURI: 'b', name: 'Anna (Premium)', lang: 'de-DE' },
    { voiceURI: 'c', name: 'Samantha', lang: 'en-US' },
  ];
  assert.equal(pickVoice(voices, normalizeVoiceSettings({})).voiceURI, 'b');
  assert.equal(pickVoice(voices, normalizeVoiceSettings({ voiceURI: 'a' })).voiceURI, 'a');
  assert.equal(rankVoice(voices[2], 'de-DE'), -1);
  assert.equal(pickVoice(voices, normalizeVoiceSettings({ lang: 'bs-BA' })), null);
});

test('Manifest: 5 Sender, eindeutige IDs, Sender 5 vollständig', () => {
  const m = JSON.parse(fs.readFileSync(new URL('../public/radio-manifest.json', import.meta.url)));
  const ids = m.channels.flatMap((c) => [c.id, ...c.tracks.map((t) => t.id)]);
  assert.equal(new Set(ids).size, ids.length);
  const ez = m.channels.find((c) => c.id === 'exil-suite');
  assert.ok(ez); assert.equal(ez.tracks.length, 5);
  for (const t of ez.tracks) { assert.ok(t.durationSec > 0); assert.match(t.audioUrl, /^\/audio\/exil-suite-0\d\.mp3$/); }
});

// Wächter (14.12.): Der Sender hat keine UKW-Frequenz. Nichts darf „FM …“ ansagen,
// und die Signal-Synthese muss online als Funktion existieren (sonst 404-Seite statt JSON).
test('keine FM-Frequenz in Ansagen und Kanälen', async () => {
  const fs = await import('node:fs');
  const m = JSON.parse(fs.readFileSync(new URL('../public/radio-manifest.json', import.meta.url), 'utf8'));
  const text = JSON.stringify(m);
  assert.ok(!/\bFM\s*\d/.test(text), 'Manifest nennt noch eine FM-Frequenz');
  for (const c of m.channels) assert.notEqual(c.band, 'FM');
});

test('stripFrequency entfernt gesprochene und geschriebene Frequenzen', async () => {
  const { stripFrequency } = await import('../src/utils/speechCue.ts');
  assert.equal(stripFrequency('FM 124.0 — Berliner Technofreude.'), 'Berliner Technofreude.');
  assert.equal(stripFrequency('FM eins null eins Komma fünf. Exil Suite.'), 'Exil Suite.');
});

test('Signal-Synthese ist als Vercel-Funktion vorhanden', async () => {
  const fs = await import('node:fs');
  assert.ok(fs.existsSync(new URL('../api/synthesize-radio-item.ts', import.meta.url)));
});

test('Kanal FOLK.NICE: 5 Stücke, je Groove + Melodie, nur eigene Synthese', () => {
  const m = JSON.parse(fs.readFileSync(new URL('../public/radio-manifest.json', import.meta.url)));
  const fn = m.channels.find((c) => c.id === 'folk-nice');
  assert.ok(fn); assert.equal(fn.tracks.length, 5);
  const grooves = fn.tracks.map((t) => t.styleTags.join(' '));
  for (const g of ['techno', 'hip-hop', 'trip-hop', 'ska']) assert.ok(grooves.some((x) => x.includes(g)), g);
  for (const t of fn.tracks) { assert.equal(t.melody.length, 16); assert.equal(t.audioUrl, ''); }
});

test('jeder Sender hat alle fünf Aufnahmen, Schrift und passende Wortzeiten', async () => {
  const { SENDERSTIMMEN } = await import('../src/data/senderstimmen.ts');
  const { aufnahmeUrl } = await import('../src/utils/stationVoices.ts');
  const m = JSON.parse(fs.readFileSync(new URL('../public/radio-manifest.json', import.meta.url), 'utf8'));
  for (const c of m.channels) {
    const s = SENDERSTIMMEN[c.id];
    assert.ok(s, c.id);
    assert.ok(fs.existsSync(new URL(`../public/schrift/${s.schrift}.woff2`, import.meta.url)), s.schrift);
    assert.deepEqual(Object.keys(s.aufnahmen).sort(), ['eigene', 'natuerlich', 'roboter', 'schlicht', 'verfremdet']);
    for (const [art, a] of Object.entries(s.aufnahmen)) {
      assert.ok(fs.statSync(new URL(`../public${aufnahmeUrl(c.id, art)}`, import.meta.url)).size > 10000);
      const zeiten = a.worte.map((w) => w[1]);
      assert.deepEqual(zeiten, [...zeiten].sort((x, y) => x - y));
      assert.ok(zeiten.at(-1) < a.dauer, `${c.id} ${art}`);
      assert.ok(!/\bFM\b/.test(a.worte.map((w) => w[0]).join(' ')));
    }
  }
});

test('Stimmwahl: Unbekanntes fliegt raus, ohne Wahl spricht die natürliche Stimme', async () => {
  const { normalizeStimmWahl, stimmeVon, worteBis } = await import('../src/utils/stationVoices.ts');
  assert.deepEqual(normalizeStimmWahl({ 'exil-suite': 'roboter', 'folk-nice': 'quatsch', fremd: 'eigene' }), { 'exil-suite': 'roboter' });
  assert.deepEqual(normalizeStimmWahl(null), {});
  assert.equal(stimmeVon('exil-suite'), 'natuerlich');
  assert.equal(worteBis([['a', 0.1], ['b', 0.5]], 0.3), 1);
});

test('Senderansage spielt die gewählte Aufnahme, eine abgelöste stört die neue nicht', async () => {
  const { registerSenderAnsage, speakStationCue, zeigeAnsageStumm, stopStationCueSpeech } = await import('../src/utils/speechCue.ts');
  const { waehleStimme, aktuellerLauf } = await import('../src/utils/stationVoices.ts');
  const audios = [];
  globalThis.Audio = class {
    constructor(url) { this.url = url; this.currentTime = 0; audios.push(this); }
    play() { return new Promise((_, nein) => { this.nein = nein; }); }
    pause() { this.nein(new Error('abgebrochen')); }
  };
  try {
    registerSenderAnsage('Exil Suite. Unterwegs.', 'exil-suite');
    speakStationCue('Exil Suite. Unterwegs.');
    waehleStimme('exil-suite', 'eigene');
    speakStationCue('Exil Suite. Unterwegs.');
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(audios.map((a) => a.url), ['/audio/stimme/exil-suite-natuerlich.mp3', '/audio/stimme/exil-suite-eigene.mp3']);
    audios[1].currentTime = 1.5;
    assert.equal(aktuellerLauf().zeit(), 1.5);
    audios[1].onended();
    assert.equal(aktuellerLauf(), null);
    zeigeAnsageStumm('Exil Suite. Unterwegs.');
    assert.equal(audios.length, 2);
    assert.equal(aktuellerLauf().sender, 'exil-suite');
  } finally {
    stopStationCueSpeech();
    waehleStimme('exil-suite', 'natuerlich');
    delete globalThis.Audio;
  }
});

test('Ansage ohne Aufnahme bleibt Text, Gerätestimme spricht nur auf Wunsch', async () => {
  const { speakStationCue } = await import('../src/utils/speechCue.ts');
  const gesprochen = [];
  globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  globalThis.window = { speechSynthesis: { cancel() {}, getVoices: () => [], speak: (u) => gesprochen.push(u.text) } };
  try {
    let ende = 0;
    speakStationCue('Ohne Aufnahme', { onEnd: () => { ende += 1; } });
    assert.deepEqual(gesprochen, []);
    assert.equal(ende, 1);
    speakStationCue('Auf Wunsch', undefined, { deviceVoice: true });
    assert.deepEqual(gesprochen, ['Auf Wunsch']);
  } finally {
    delete globalThis.window;
    delete globalThis.SpeechSynthesisUtterance;
  }
});

// Gratis mit Suno erstellt: nur ohne Einnahmen erlaubt, darum löschbar in der Radio-Bibliothek und nie im Repo.
test('Kanal REAL STATE OF THINGS: zehn Stücke aus der Radio-Bibliothek, Herkunft genannt', () => {
  const m = JSON.parse(fs.readFileSync(new URL('../public/radio-manifest.json', import.meta.url)));
  const c = m.channels.find((x) => x.id === 'real-state-of-things');
  assert.ok(c); assert.equal(c.tracks.length, 10);
  assert.equal(new Set(c.tracks.map((t) => t.audioUrl)).size, 10);
  for (const t of c.tracks) {
    assert.match(t.audioUrl, /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/bibliothek\/real-state-of-things\/[\w-]+\.mp3$/);
    assert.match(t.artist, /mit Suno erstellt/);
    assert.ok(t.durationSec > 60 && t.bpm > 40);
  }
  assert.ok(fs.existsSync(new URL(`..${c.defaultCover}`, import.meta.url)));
});
