import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeJamRelease, masterHash } from '../src/utils/jamRelease.ts';

function parseZipEntries(buf) {
  let offset = 0;
  const entries = {};
  while (buf.readUInt32LE(offset) === 0x04034b50) {
    const size = buf.readUInt32LE(offset + 18);
    const n = buf.readUInt16LE(offset + 26);
    const start = offset + 30 + n + buf.readUInt16LE(offset + 28);
    entries[buf.subarray(offset + 30, offset + 30 + n).toString()] = buf.subarray(
      start,
      start + size
    );
    offset = start + size;
  }
  return { entries, centralOffset: offset };
}

test('stable work id and valid stored ZIP entries', async () => {
  const audio = new Blob(['test audio bytes'], { type: 'audio/wav' });
  const take = {
    blob: audio,
    filename: 'jam.wav',
    durationSec: 5,
    context: {
      channelId: 'test',
      bpm: 124,
      capturedAt: '2026-12-10T00:00:00Z',
      input: 'deck',
    },
  };
  const a = await makeJamRelease(take);
  const b = await makeJamRelease(take);
  const sha = createHash('sha256').update('test audio bytes').digest('hex');

  assert.equal(await masterHash(audio), sha);
  assert.equal(a.trackId, 'jam-' + sha);
  assert.equal(a.trackId, b.trackId);

  const buf = Buffer.from(await a.blob.arrayBuffer());
  const { entries, centralOffset } = parseZipEntries(buf);

  assert.equal(entries['master.wav'].toString(), 'test audio bytes');
  const meta = JSON.parse(entries['release.json'].toString());
  assert.equal(meta.master_sha256, sha);
  assert.equal(meta.visibility, 'private');
  assert.equal(meta.release_status, 'draft');
  assert.equal(buf.readUInt32LE(centralOffset), 0x02014b50);
  assert.equal(buf.readUInt32LE(buf.length - 22), 0x06054b50);

  await assert.rejects(makeJamRelease({ ...take, blob: new Blob([]) }));
});

test('bundles HerrQünstla production extras (lyrics, soundSpec, honest distribution status)', async () => {
  const audio = new Blob(['herr-quenstla-master'], { type: 'audio/wav' });
  const coverData = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const res = await makeJamRelease({
    blob: audio,
    filename: 'session.wav',
    durationSec: 12,
    context: {
      channelId: 'quwantenmatthe-schnittkante',
      bpm: 112,
      capturedAt: '2026-12-10T05:00:00Z',
      input: 'deck+mic',
    },
    extras: {
      title: 'See Jam Industrial',
      sourceKind: 'url',
      sourceRef: 'https://soundcloud.com/example/jam',
      soundSpec: {
        bpm: 112,
        groove: 'industrial',
        intensity: 4,
        drive: 0.55,
        fullSpectrum: true,
        styleTags: ['industrial', 'trip-hop'],
        toneSequence: [1, 7, 13, 19],
      },
      lyricsPack: {
        mode: 'kuno-lyrics',
        cues: ['[ID] HERRQÜNSTLA // 112 BPM'],
        structuredLyrics: '[INTRO]\nEisen am See.',
        generatorPrompt: '112 bpm, industrial trip-hop',
      },
      coverBytes: { ext: 'jpg', bytes: coverData },
    },
  });

  const buf = Buffer.from(await res.blob.arrayBuffer());
  const { entries } = parseZipEntries(buf);
  assert.ok(entries['lyrics.txt']);
  assert.match(entries['lyrics.txt'].toString(), /Eisen am See/);
  assert.deepEqual(Array.from(entries['cover.jpg']), Array.from(coverData));

  const meta = JSON.parse(entries['release.json'].toString());
  assert.equal(meta.title, 'See Jam Industrial');
  assert.equal(meta.distribution.twitch, 'not-connected');
  assert.equal(meta.distribution.soundcloud, 'not-connected');
  assert.equal(meta.distribution.youtube, 'not-connected');
  assert.equal(meta.sound_spec.groove, 'industrial');
});
