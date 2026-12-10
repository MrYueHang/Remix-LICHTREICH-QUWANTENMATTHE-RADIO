// Local, dependency-free release & mix package builders. No network or publishing side effects.

export interface JamContext {
  channelId: string;
  bpm: number;
  capturedAt: string;
  input: 'deck' | 'deck+mic';
}

export interface JamReleaseExtras {
  title?: string;
  soundSpec?: {
    bpm: number;
    groove: string;
    intensity: number;
    drive: number;
    fullSpectrum: boolean;
    styleTags: string[];
    toneSequence: (number | null)[];
  };
  lyricsPack?: {
    mode: string;
    cues: string[];
    structuredLyrics?: string;
    generatorPrompt?: string;
  };
  sourceKind?: string;
  sourceRef?: string;
  coverBytes?: {
    ext: 'jpg' | 'png' | 'webp';
    bytes: Uint8Array;
  };
}

export async function masterHash(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// ZIP store (no compression). UTF-8 entries, classic ZIP bounds.
export function zipStore(entries: { name: string; bytes: Uint8Array }[]): Blob {
  const encoder = new TextEncoder();
  const local: BlobPart[] = [];
  const central: BlobPart[] = [];
  let offset = 0;
  let centralSize = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const data = entry.bytes;
    const crc = crc32(data);

    const h = new ArrayBuffer(30);
    const v = new DataView(h);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 0x800, true);
    v.setUint16(12, 0x21, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, data.length, true);
    v.setUint32(22, data.length, true);
    v.setUint16(26, name.length, true);

    const ch = new ArrayBuffer(46);
    const cv = new DataView(ch);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x800, true);
    cv.setUint16(14, 0x21, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);

    local.push(h, new Uint8Array(name), new Uint8Array(data));
    central.push(ch, new Uint8Array(name));
    offset += 30 + name.length + data.length;
    centralSize += 46 + name.length;
  }

  const end = new ArrayBuffer(22);
  const ev = new DataView(end);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  return new Blob([...local, ...central, end], { type: 'application/zip' });
}

export async function makeJamRelease(take: {
  blob: Blob;
  filename: string;
  durationSec: number;
  context: JamContext;
  extras?: JamReleaseExtras;
}): Promise<{ blob: Blob; filename: string; trackId: string }> {
  if (!take.blob.size || take.blob.size > 200 * 1024 * 1024) {
    throw new Error(
      'Release-Paket: Audio leer oder größer als 200 MB. Einzeldatei separat sichern.'
    );
  }

  const buffer = await take.blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const sha = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  const trackId = 'jam-' + sha;
  const ext = take.filename.match(/\.(wav|webm|m4a|ogg)$/i)?.[1]?.toLowerCase() || 'bin';
  const audioName = 'master.' + ext;

  const extras = take.extras;
  const coverRef = extras?.coverBytes ? `cover.${extras.coverBytes.ext}` : undefined;
  const lyricsParts = [
    ...(extras?.lyricsPack?.cues?.length
      ? ['[FUNK-CUES]', ...extras.lyricsPack.cues, '']
      : []),
    ...(extras?.lyricsPack?.structuredLyrics?.trim()
      ? ['[LYRICS]', extras.lyricsPack.structuredLyrics.trim(), '']
      : []),
    ...(extras?.lyricsPack?.generatorPrompt?.trim()
      ? ['[GENERATOR-PROMPT]', extras.lyricsPack.generatorPrompt.trim()]
      : []),
  ];
  const lyricsText = lyricsParts.join('\n').trim();

  const metadata = {
    schema: 'lichtreich.jam-release/1',
    studio: 'HerrQünstla Production Environment',
    track_id: trackId,
    master_sha256: sha,
    title: extras?.title?.trim() || take.filename.replace(/\.[^.]+$/, ''),
    version: 1,
    source: {
      ...take.context,
      ...(extras?.sourceKind ? { input_kind: extras.sourceKind } : {}),
      ...(extras?.sourceRef ? { input_ref: extras.sourceRef } : {}),
    },
    duration_sec: take.durationSec,
    audio_ref: audioName,
    ...(coverRef ? { cover_ref: coverRef } : {}),
    ...(lyricsText ? { lyrics_ref: 'lyrics.txt' } : {}),
    ...(extras?.soundSpec ? { sound_spec: extras.soundSpec } : {}),
    ...(extras?.lyricsPack ? { lyrics_pack: extras.lyricsPack } : {}),
    mime_type: take.blob.type,
    bytes: take.blob.size,
    visibility: 'private',
    rights_status: 'unreviewed',
    release_status: 'draft',
    outputs: {
      radio: 'local-deck-ready',
      track: 'master-and-zip',
      mix: '4-spur-session-ready',
      video: 'local-webm-render-ready',
    },
    distribution: {
      radio: 'draft',
      twitch: 'not-connected',
      soundcloud: 'not-connected',
      youtube: 'not-connected',
      social: 'draft',
    },
  };

  const encoder = new TextEncoder();
  const entries: { name: string; bytes: Uint8Array }[] = [
    { name: audioName, bytes: new Uint8Array(buffer) },
    { name: 'release.json', bytes: encoder.encode(JSON.stringify(metadata, null, 2)) },
  ];

  if (lyricsText) {
    entries.push({ name: 'lyrics.txt', bytes: encoder.encode(lyricsText) });
  }
  if (extras?.coverBytes) {
    entries.push({ name: coverRef!, bytes: extras.coverBytes.bytes });
  }

  return {
    blob: zipStore(entries),
    filename: trackId.slice(0, 24) + '.zip',
    trackId,
  };
}
