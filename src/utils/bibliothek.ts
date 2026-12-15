// Online-Bibliothek des Radios: eigene Stücke für alle Hörer, gespeichert im Vercel Blob.
import { upload } from '@vercel/blob/client';
import type { RadioManifest, RadioTrack } from '../types/radio';

export const STUDIO_KEY_STORAGE = 'lr_radio_studio_key';

export interface BibliothekEintrag {
  channelId: string;
  title: string;
  url: string;
  size: number;
  uploadedAt: string;
}

export function studioKey(): string | null {
  try {
    return window.localStorage.getItem(STUDIO_KEY_STORAGE);
  } catch {
    return null;
  }
}

export function safeFileName(name: string): string {
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot).toLowerCase() : '';
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return (base || 'stueck') + ext;
}

export async function ladeBibliothek(): Promise<BibliothekEintrag[]> {
  try {
    const res = await fetch('/api/bibliothek', { cache: 'no-store' });
    if (!res.ok) return [];
    const data = (await res.json()) as { tracks?: BibliothekEintrag[] };
    return Array.isArray(data.tracks) ? data.tracks : [];
  } catch {
    return [];
  }
}

export function eintragZuTrack(e: BibliothekEintrag, channel: RadioManifest['channels'][number]): RadioTrack {
  const lead = channel.tracks[0];
  return {
    id: `bib-${e.url.split('/').pop()}`,
    title: e.title,
    artist: 'Radio-Bibliothek',
    bpm: lead?.bpm ?? 124,
    durationSec: 180,
    cover: channel.defaultCover,
    audioUrl: e.url,
    toneSequence: channel.toneSequence,
    cue: `${channel.band} ${channel.frequency} · ${e.title}`,
  };
}

/** Hängt die Online-Stücke an ihre Kanäle an (ohne Doppelte). */
export function mitBibliothek(manifest: RadioManifest, eintraege: BibliothekEintrag[]): RadioManifest {
  if (eintraege.length === 0) return manifest;
  return {
    ...manifest,
    channels: manifest.channels.map((ch) => {
      const eigene = eintraege.filter((e) => e.channelId === ch.id);
      if (eigene.length === 0) return ch;
      const vorhanden = new Set(ch.tracks.map((t) => t.audioUrl));
      const neu = eigene.filter((e) => !vorhanden.has(e.url)).map((e) => eintragZuTrack(e, ch));
      return { ...ch, tracks: [...ch.tracks, ...neu] };
    }),
  };
}

export async function hochladen(file: File, channelId: string, key: string): Promise<BibliothekEintrag> {
  const pathname = `bibliothek/${channelId}/${safeFileName(file.name)}`;
  const blob = await upload(pathname, file, {
    access: 'public',
    handleUploadUrl: '/api/bibliothek',
    clientPayload: JSON.stringify({ key }),
    multipart: file.size > 8 * 1024 * 1024,
  });
  const title = file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim() || 'Ohne Titel';
  return { channelId, title, url: blob.url, size: file.size, uploadedAt: new Date().toISOString() };
}
