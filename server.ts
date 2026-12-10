import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const VALID_KINDS = new Set(['photo', 'url', 'notebook', 'topic']);
const VALID_LYRIC_MODES = new Set(['off', 'cues', 'kuno-lyrics']);
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const CHANNEL_CATALOG = [
  {
    id: 'berliner-technofreude',
    frequency: 'FM 124.0',
    name: 'BERLINER TECHNOFREUDE',
    bpmRange: '120–138',
    profile: 'Trockener Berliner Techno, Betonhalle, 909-Raster, Moog-Sub, minimale Modulation.',
  },
  {
    id: 'quwantenmatthe-schnittkante',
    frequency: 'FM 128.8',
    name: 'QUWANTENMATTHE SCHNITTKANTE',
    bpmRange: '124–136',
    profile: 'Schnittkante, Reibung, Rasterbruch, asymmetrische Transienten, QuWantenMATThE.',
  },
  {
    id: 'triphop-keller',
    frequency: 'FM 085.0',
    name: 'TRIP-HOP KELLER',
    bpmRange: '78–96',
    profile: 'Tiefer Sub-Anker, Untergeschoss, Dub-Raum, Silbergelatine, reduzierte Schläge.',
  },
  {
    id: 'ska-hugo-bruch',
    frequency: 'FM 128.4',
    name: 'SKA-HUGO BRUCH',
    bpmRange: '134–152',
    profile: 'Vorwärtsdrang, hart & klar, Offbeat-Bruch, Blech-Transienten, schnelle Kante.',
  },
];

const VALID_CHANNEL_IDS = new Set(CHANNEL_CATALOG.map((c) => c.id));

const TONE_BANK_GUIDE = `
30-TON-BANK (T01..T30, verwende ausschließlich Ganzzahlen 1..30):
- 1..6 (CORE): Tiefer Sub-Anker (45..65 Hz, Sinus/Dreieck)
- 7..12 (GRID): Trockene Raster-Klicks & Transienten (920..2250 Hz)
- 13..18 (SHEAR): Schnittkanten- & Reibungstöne (146..370 Hz Sawtooth/Square)
- 19..24 (PULSE): Treibende Mittel-Impulse (110..220 Hz)
- 25..30 (CUE): Trockene Sender-/Signal-Marks (523..1318 Hz)
`.trim();

function isBlockedPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

const TRACKING_QUERY_PARAMS = new Set([
  'si',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'igshid',
]);

function extractUrlMetadataHints(rawUrl: string): {
  cleanUrl: string;
  host: string;
  segments: string[];
  readableTitleHint: string;
} {
  try {
    const parsed = new URL(rawUrl);
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_QUERY_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) {
        parsed.searchParams.delete(key);
      }
    }
    const cleanUrl = parsed.toString();
    const rawSegments = parsed.pathname
      .split('/')
      .map((s) => decodeURIComponent(s).trim())
      .filter(Boolean);
    const cleanedWords = rawSegments.map((seg) =>
      seg
        .replace(/[-_]+/g, ' ')
        .replace(/\b\d{6,}\b/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    ).filter(Boolean);

    return {
      cleanUrl,
      host: parsed.hostname.replace(/^www\./i, ''),
      segments: rawSegments,
      readableTitleHint: cleanedWords.join(' — '),
    };
  } catch {
    return {
      cleanUrl: rawUrl,
      host: '',
      segments: [],
      readableTitleHint: rawUrl,
    };
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeToneSequence(rawSeq: unknown, fallbackChannelId: string): (number | null)[] {
  const defaults: Record<string, (number | null)[]> = {
    'berliner-technofreude': [3, null, 7, 20, 4, 8, 13, 25, 3, 21, 10, 14, 2, 11, 22, 26],
    'quwantenmatthe-schnittkante': [1, 9, 13, 10, 2, 9, 15, 11, 1, 9, 16, 10, 4, 14, 18, 28],
    'triphop-keller': [1, null, 7, 20, 1, 13, null, 8, 2, 22, 15, null, 5, 14, 19, 26],
    'ska-hugo-bruch': [5, 10, 23, 11, 6, 10, 17, 12, 5, 10, 24, 11, 6, 16, 18, 30],
  };
  const fallback = defaults[fallbackChannelId] ?? defaults['quwantenmatthe-schnittkante'];
  if (!Array.isArray(rawSeq) || rawSeq.length === 0) return fallback;

  const cleaned: (number | null)[] = [];
  for (let i = 0; i < 16; i++) {
    const rawVal = rawSeq[i % rawSeq.length];
    if (rawVal === null || rawVal === undefined) {
      cleaned.push(null);
      continue;
    }
    const val = Number(rawVal);
    if (Number.isFinite(val)) {
      cleaned.push(Math.max(1, Math.min(30, Math.round(val))));
    } else {
      cleaned.push(fallback[i]);
    }
  }
  return cleaned;
}

const UNIVERSAL_ITEM_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    source: {
      type: Type.OBJECT,
      properties: {
        extractedEssence: {
          type: Type.STRING,
          description: '1 bis 2 harte, präzise Sätze auf Deutsch, worum es wirklich geht. Keine Floskeln.',
        },
      },
      required: ['extractedEssence'],
    },
    soundSpec: {
      type: Type.OBJECT,
      properties: {
        channelId: {
          type: Type.STRING,
          description:
            'Eine der vier Kanal-IDs: berliner-technofreude, quwantenmatthe-schnittkante, triphop-keller, ska-hugo-bruch.',
        },
        bpm: {
          type: Type.INTEGER,
          description: 'Passende BPM Zahl zwischen 60 und 180.',
        },
        styleTags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '4 bis 6 präzise englische/deutsche Audio-Style-Tags wie dry berlin techno, TR-909, moog sub, no pop vocals.',
        },
        toneSequence: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER },
          description: 'Exakt 16 Ganzzahlen von 1 bis 30 aus T01..T30.',
        },
        cutEdgeNote: {
          type: Type.STRING,
          description: '1 bis 2 klare Sätze auf Deutsch: Wo liegt der Bruch / die Schnittkante im Sound und Thema?',
        },
      },
      required: ['channelId', 'bpm', 'styleTags', 'toneSequence', 'cutEdgeNote'],
    },
    lyricsPack: {
      type: Type.OBJECT,
      properties: {
        cues: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '2 bis 4 ultrakurze Funk-Marks (z. B. FM 128.8 · SCHNITTKANTE AKTIV). Leer bei mode=off.',
        },
        structuredLyrics: {
          type: Type.STRING,
          description: 'Strukturierte Lyrics mit Sektionen wie [Intro], [Verse 1], [Break], [Outro]. Nur gefüllt bei mode=kuno-lyrics, sonst leerer String.',
        },
        generatorPrompt: {
          type: Type.STRING,
          description: 'Kompakter Style-Prompt für Kuno/Suno/Audio-Tools (max 220 Zeichen, kommasepariert).',
        },
      },
      required: ['cues', 'structuredLyrics', 'generatorPrompt'],
    },
  },
  required: ['source', 'soundSpec', 'lyricsPack'],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/synthesize-radio-item', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        kind?: string;
        ref?: string;
        content?: string;
        lyricMode?: string;
        voiceEnabled?: boolean;
        preferredChannelId?: string;
        styleExpansion?: unknown;
        imageBase64?: string;
        imageMimeType?: string;
      };

      const kind = typeof body.kind === 'string' ? body.kind.trim() : '';
      const lyricMode = typeof body.lyricMode === 'string' ? body.lyricMode.trim() : 'cues';
      const ref = typeof body.ref === 'string' ? body.ref.trim() : '';
      const content = typeof body.content === 'string' ? body.content.trim() : '';
      const voiceEnabled = Boolean(body.voiceEnabled);
      const preferredChannelId =
        typeof body.preferredChannelId === 'string' && VALID_CHANNEL_IDS.has(body.preferredChannelId)
          ? body.preferredChannelId
          : 'auto';
      const styleExpansion = Array.isArray(body.styleExpansion)
        ? body.styleExpansion
            .map((s) => (typeof s === 'string' ? s.trim() : ''))
            .filter(Boolean)
            .map((s) => s.slice(0, 48))
            .slice(0, 6)
        : [];

      if (!VALID_KINDS.has(kind)) {
        res.status(400).json({ error: 'Ungültiger Quelltyp (photo, url, notebook oder topic erwartet).' });
        return;
      }

      if (!VALID_LYRIC_MODES.has(lyricMode)) {
        res.status(400).json({ error: 'Ungültiger Lyric-Modus (off, cues oder kuno-lyrics erwartet).' });
        return;
      }

      if (!ref && kind !== 'notebook') {
        res.status(400).json({ error: 'Bitte Referenz, URL, Datei oder Stichwort angeben.' });
        return;
      }

      if (kind === 'url') {
        let parsed: URL;
        try {
          parsed = new URL(ref);
        } catch {
          res.status(400).json({ error: 'Bitte eine gültige http(s)-URL eingeben.' });
          return;
        }
        if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || isBlockedPrivateHost(parsed.hostname)) {
          res.status(400).json({ error: 'Diese URL ist für die Analyse nicht zulässig.' });
          return;
        }
      }

      if (kind === 'photo') {
        if (
          typeof body.imageBase64 !== 'string' ||
          !body.imageBase64 ||
          typeof body.imageMimeType !== 'string' ||
          !ALLOWED_IMAGE_MIME_TYPES.has(body.imageMimeType)
        ) {
          res.status(400).json({ error: 'Bitte ein gültiges Bild (JPG, PNG, WEBP oder GIF) hochladen.' });
          return;
        }
      }

      const ai = getGeminiClient();

      let urlExtractedSummary = '';
      let urlHints: ReturnType<typeof extractUrlMetadataHints> | null = null;
      if (kind === 'url') {
        urlHints = extractUrlMetadataHints(ref);
        try {
          const urlPrompt = `Analysiere die Seite unter ${urlHints.cleanUrl}. Fasse in 4 bis 6 präzisen deutschen Sätzen zusammen, worum es inhaltlich geht, welche Ästhetik/Spannung/Kernaussage dort steckt und welche Begriffe/Künstler/Genres zentral sind. Keine Floskeln.`;
          const urlResponse = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: urlPrompt,
            config: {
              tools: [{ urlContext: {} }],
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          });
          urlExtractedSummary = (urlResponse.text || '').trim();
        } catch (urlErr) {
          console.warn('urlContext fallback to URL slug parsing:', urlErr instanceof Error ? urlErr.message : urlErr);
          urlExtractedSummary = '';
        }
      }

      const channelInstruction =
        preferredChannelId === 'auto'
          ? 'Wähle den am besten passenden Kanal aus den 4 verfügbaren Kanälen.'
          : `Nutze zwingend channelId="${preferredChannelId}" und richte BPM, Style-Tags und Sequenz exakt daran aus.`;

      const lyricInstruction =
        lyricMode === 'off'
          ? 'lyricMode ist "off": cues muss ein leeres Array [] sein und structuredLyrics muss ein leerer String "" sein. Rein instrumentaler Fokus.'
          : lyricMode === 'cues'
          ? 'lyricMode ist "cues": Erzeuge 2 bis 4 ultrakurze Funk-Marks in cues (je max. 6 Wörter, deutsch, trocken, ohne Pop-Kitsch). structuredLyrics muss ein leerer String "" sein.'
          : 'lyricMode ist "kuno-lyrics": Erzeuge 2 bis 3 ultrakurze Funk-Marks in cues UND fülle structuredLyrics mit prägnanten, trockenen deutschen Underground-Lyrics in Sektionen ([Intro], [Verse 1], [Break], [Verse 2], [Outro]) passend für Kuno/Suno.';

      const styleExpansionInstruction =
        styleExpansion.length > 0
          ? `5. STIL-EXPANSION AKTIV (${styleExpansion.join(' + ')}): Integriere diese Stil-Richtungen zwingend in styleTags (z. B. "industrial", "trip-hop", "hip-hop", "dry berlin techno"), passe BPM, 4-Spur-Kombination (CORE 1..6, GRID 7..12, SHEAR 13..18, PULSE 19..30), cutEdgeNote und generatorPrompt spürbar gesteigert und druckvoll an.`
          : '5. Wenn der Input auf Musik/Genres hinweist (z. B. Industrial, Hip-Hop, Trip-Hop, Techno, Jam), übernimm die passenden Genre-Tags klar in styleTags und toneSequence.';

      const systemInstruction = `
Du bist der Signal-Kurator von "LICHTREICH // QUWANTENMATTHE RADIO", einem konstruktivistischen Bauhaus-Underground-Sender mit 4-Spur DJ-Tool (CORE 01–06, GRID 07–12, SHEAR 13–18, PULSE 19–30).
Deine Sprache ist direkt, trocken, präzise, ohne Pop-Kitsch, ohne Werbefloskeln.

Verfügbare Kanäle:
${CHANNEL_CATALOG.map(
  (c) => `- ${c.id} (${c.frequency}, ${c.name}, ${c.bpmRange} BPM): ${c.profile}`
).join('\n')}

${TONE_BANK_GUIDE}

Regeln:
1. ${channelInstruction}
2. ${lyricInstruction}
3. toneSequence muss exakt 16 Ganzzahlen zwischen 1 und 30 enthalten, die alle 4 DJ-Tool-Spuren sinnvoll bespielen (CORE 1–6 für Sub/Kick-Anker, GRID 7–12 für Transienten, SHEAR 13–18 für Industrial-Reibung/Schnittkante, PULSE 19–30 für Impulse & Cues).
4. generatorPrompt soll ein kompakter, sofort nutzbarer Style-Prompt für Kuno/Suno/Audio-Tools sein (z. B. "118 bpm, industrial trip-hop crossover, heavy sub kick, metallic shear, swung boom-bap snare, no pop vocals").
${styleExpansionInstruction}
`.trim();

      const textContextLines = [
        `Quelltyp: ${kind}`,
        `Referenz: ${urlHints?.cleanUrl || ref || 'Notebook-Notiz'}`,
      ];
      if (urlHints && urlHints.readableTitleHint) {
        textContextLines.push(
          `URL-Struktur & Titel-Hinweis (${urlHints.host}): ${urlHints.readableTitleHint}`
        );
      }
      if (urlExtractedSummary) {
        textContextLines.push(`Extrahierter URL-Inhalt:\n${urlExtractedSummary}`);
      } else if (kind === 'url') {
        textContextLines.push(
          'Hinweis: Die Zielseite (z. B. SoundCloud/Audio-Plattform) liefert keinen offenen Volltext. Nutze Host, Künstler/Pfad-Slug und ggf. Stil-Expansion ehrlich und ohne Halluzinationen.'
        );
      }
      if (styleExpansion.length > 0) {
        textContextLines.push(`Gewünschte Stil-Expansion / Tracks: ${styleExpansion.join(', ')}`);
      }
      if (content) {
        textContextLines.push(`Inhalt / Notizen:\n${content.slice(0, 12000)}`);
      }
      if (kind === 'photo') {
        textContextLines.push('Analysiere das beigefügte Bild visuell, atmosphärisch und strukturell.');
      }

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [];

      if (kind === 'photo' && body.imageBase64 && body.imageMimeType) {
        parts.push({
          inlineData: {
            mimeType: body.imageMimeType,
            data: body.imageBase64,
          },
        });
      }
      parts.push({ text: textContextLines.join('\n\n') });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: UNIVERSAL_ITEM_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        source?: { extractedEssence?: string };
        soundSpec?: {
          channelId?: string;
          bpm?: number;
          styleTags?: string[];
          toneSequence?: number[];
          cutEdgeNote?: string;
        };
        lyricsPack?: {
          cues?: string[];
          structuredLyrics?: string;
          generatorPrompt?: string;
        };
      };

      const resolvedChannelId =
        preferredChannelId !== 'auto'
          ? preferredChannelId
          : parsed.soundSpec?.channelId && VALID_CHANNEL_IDS.has(parsed.soundSpec.channelId)
          ? parsed.soundSpec.channelId
          : 'quwantenmatthe-schnittkante';

      const bpmRaw = Number(parsed.soundSpec?.bpm ?? 128);
      const bpm = Number.isFinite(bpmRaw) ? Math.max(60, Math.min(180, Math.round(bpmRaw))) : 128;

      const styleTags = Array.isArray(parsed.soundSpec?.styleTags)
        ? parsed.soundSpec!.styleTags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
        : ['dry berlin techno', '30-ton-kern', 'no pop vocals'];

      const toneSequence = sanitizeToneSequence(parsed.soundSpec?.toneSequence, resolvedChannelId);

      const cues =
        lyricMode === 'off'
          ? []
          : Array.isArray(parsed.lyricsPack?.cues)
          ? parsed.lyricsPack!.cues.map((c) => String(c).trim()).filter(Boolean).slice(0, 6)
          : [];

      const structuredLyricsRaw = String(parsed.lyricsPack?.structuredLyrics ?? '').trim();

      const item = {
        id: `uri-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        source: {
          kind,
          ref: urlHints?.cleanUrl || ref || 'Notebook-Einspeisung',
          extractedEssence:
            String(parsed.source?.extractedEssence ?? '').trim() ||
            'Verdichtetes Signal ohne Begleittext.',
        },
        soundSpec: {
          channelId: resolvedChannelId,
          bpm,
          styleTags,
          toneSequence,
          cutEdgeNote:
            String(parsed.soundSpec?.cutEdgeNote ?? '').trim() ||
            'Schnittkante zwischen trockenem Sub-Anker und harter Raster-Reibung.',
        },
        lyricsPack: {
          mode: lyricMode,
          voiceEnabled: lyricMode === 'off' ? false : voiceEnabled,
          cues,
          ...(lyricMode === 'kuno-lyrics' && structuredLyricsRaw
            ? { structuredLyrics: structuredLyricsRaw }
            : {}),
          generatorPrompt:
            String(parsed.lyricsPack?.generatorPrompt ?? '').trim() ||
            `${styleTags.join(', ')}, ${bpm} bpm`,
        },
      };

      res.json({ item });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unbekannter Serverfehler';
      if (message === 'MISSING_GEMINI_API_KEY') {
        res.status(503).json({
          error: 'GEMINI_API_KEY ist nicht konfiguriert. Bitte im Secrets-Panel hinterlegen.',
        });
        return;
      }
      if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'Gemini API-Schlüssel ungültig oder nicht berechtigt. Bitte Settings > Secrets prüfen.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'Gemini API-Kontingent erschöpft. Bitte später erneut versuchen.',
        });
        return;
      }
      console.error('Synthesis error:', err);
      res.status(500).json({ error: `Signal-Synthese fehlgeschlagen: ${message}` });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LICHTREICH Radio Server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
