// Radio-Bibliothek: eigene Stücke dauerhaft online (Vercel Blob, Store lichtreich-radio-bibliothek).
// GET    /api/bibliothek            -> alle Stücke je Kanal (öffentlich, zum Abspielen)
// POST   /api/bibliothek            -> Upload-Freigabe für den Browser (nur mit Studio-Schlüssel)
// DELETE /api/bibliothek?url=...    -> Stück entfernen (nur mit Studio-Schlüssel, Kopf x-radio-key)
import { list, del, issueSignedToken } from '@vercel/blob';
import { handleUploadPresigned, type HandleUploadPresignedBody } from '@vercel/blob/client';

const PREFIX = 'bibliothek/';
const AUDIO_RE = /\.(mp3|wav|ogg|flac|m4a|aac|webm)$/i;

function keyOk(given: unknown): boolean {
  const want = process.env.RADIO_UPLOAD_KEY;
  return Boolean(want) && typeof given === 'string' && given === want;
}

export function titleFromPath(pathname: string): string {
  const file = pathname.split('/').pop() ?? pathname;
  return file
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/-[A-Za-z0-9]{20,}$/, '') // Zufalls-Endung von Blob
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Ohne Titel';
}

async function readJson(req: any): Promise<any> {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req: any, res: any) {
  try {
    if (req.method === 'GET') {
      const out: { channelId: string; title: string; url: string; size: number; uploadedAt: string }[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix: PREFIX, cursor, limit: 1000 });
        for (const b of page.blobs) {
          const parts = b.pathname.split('/');
          if (parts.length < 3 || !AUDIO_RE.test(b.pathname)) continue;
          out.push({
            channelId: parts[1],
            title: titleFromPath(b.pathname),
            url: b.url,
            size: b.size,
            uploadedAt: new Date(b.uploadedAt).toISOString(),
          });
        }
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      out.sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ ok: true, tracks: out });
    }

    if (req.method === 'POST') {
      const body = (await readJson(req)) as HandleUploadPresignedBody;
      const json = await handleUploadPresigned({
        body,
        request: req,
        getSignedToken: async (pathname, clientPayload) => {
          let key: unknown;
          try { key = JSON.parse(clientPayload || '{}').key; } catch { key = undefined; }
          if (!keyOk(key)) throw new Error('Studio-Schlüssel fehlt oder stimmt nicht.');
          if (!pathname.startsWith(PREFIX) || pathname.split('/').length !== 3) {
            throw new Error('Ungültiger Ablageort.');
          }
          const allowedContentTypes = ['audio/*', 'image/*'];
          const maximumSizeInBytes = 300 * 1024 * 1024;
          const token = await issueSignedToken({
            pathname,
            operations: ['put'],
            allowedContentTypes,
            maximumSizeInBytes,
            validUntil: Date.now() + 15 * 60 * 1000,
          });
          return { token, urlOptions: { allowedContentTypes, maximumSizeInBytes, addRandomSuffix: true } };
        },
      });
      return res.status(200).json(json);
    }

    if (req.method === 'DELETE') {
      if (!keyOk(req.headers['x-radio-key'])) return res.status(401).json({ ok: false, error: 'Studio-Schlüssel fehlt.' });
      const url = String((req.query && req.query.url) || '');
      if (!url.includes('/' + PREFIX)) return res.status(400).json({ ok: false, error: 'Ungültige Adresse.' });
      await del(url);
      return res.status(200).json({ ok: true });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ ok: false, error: 'Methode nicht erlaubt.' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return res.status(400).json({ ok: false, error: msg });
  }
}
