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
  const ez = m.channels.find((c) => c.id === 'exil-suite-zenica');
  assert.ok(ez); assert.equal(ez.tracks.length, 5);
  for (const t of ez.tracks) { assert.ok(t.durationSec > 0); assert.match(t.audioUrl, /^\/audio\/exil-suite-zenica-0\d\.mp3$/); }
});
