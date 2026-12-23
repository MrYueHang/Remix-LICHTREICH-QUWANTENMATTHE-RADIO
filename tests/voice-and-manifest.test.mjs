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

test('jede eingesprochene Ansage liegt als Datei vor', () => {
  const m = JSON.parse(fs.readFileSync(new URL('../public/radio-manifest.json', import.meta.url), 'utf8'));
  for (const c of m.channels) {
    if (c.stationCueAudio) assert.ok(fs.existsSync(new URL(`../public${c.stationCueAudio}`, import.meta.url)), c.stationCueAudio);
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
