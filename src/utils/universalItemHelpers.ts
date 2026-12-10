import type {
  InputSourceKind,
  LyricMode,
  RadioChannel,
  UniversalRadioItem,
} from '../types/radio';

export const DEFAULT_SEED_UNIVERSAL_ITEMS: UniversalRadioItem[] = [
  {
    id: 'qwm-seejam-ind-002',
    source: {
      kind: 'url',
      ref: 'https://soundcloud.com/stefan-busse-860671300/jam-am-see-with-josh-and-cavindra',
      extractedEssence:
        'Erweiterte SoundCloud-Session „Jam am See with Josh and Cavindra“: Offener See-Jam wird in ein gesteigertes 4-Spur-Hybrid aus schwerem Industrial-Druck und verschlepptem Trip-Hop-/Hip-Hop-Pocket überführt.',
    },
    soundSpec: {
      channelId: 'ch-02-schnittkante',
      bpm: 112,
      styleTags: [
        'industrial',
        'trip-hop',
        'hip-hop boom-bap',
        'heavy overdrive kick',
        'metallic shear T13-T18',
        '4-spur steigerung',
      ],
      toneSequence: [1, 7, 13, 19, 2, 10, 15, 22, 1, 9, 16, 20, 4, 14, 18, 28],
      cutEdgeNote:
        '112 BPM Hybrid-Raster: Schwere CORE-Sub-Kicks (T01/T02) und Swing-Trip-Hop-Tasche treffen auf ungeschönte Industrial-Scherungen (T13–T18) über alle 4 DJ-Spuren.',
    },
    lyricsPack: {
      mode: 'kuno-lyrics',
      voiceEnabled: false,
      cues: [
        '[ID] JAM AM SEE // INDUSTRIAL × TRIP-HOP',
        '[SPUR] 01 CORE + 02 GRID + 03 SHEAR + 04 PULSE',
        '[CUT] SCHWERE TASCHE · HARTE KANTE · 112 BPM',
        '[END] SEE-EXPANSION VOLL AUSGESTEUERT',
      ],
      structuredLyrics:
        '[INTRO]\nAm See. Schweres Eisen im Wasser.\nVier Spuren ziehen an.\n\n[VERSE 1]\nJosh hält den Sub.\nCavindra schneidet quer.\nTrip-Hop-Tasche kippt in Industrial-Takt.\n\n[BREAK]\nKeine Welle weich.\nNur Drive, Kick und Schnitt.\n\n[OUTRO]\nAlle Spuren offen. Ende.',
      generatorPrompt:
        '112 bpm, gritty industrial trip-hop hip-hop crossover, heavy saturated sub kick, crisp swung boom-bap snare, raw metallic modular shear, Berlin warehouse pressure, dry analog mix, no pop vocals',
    },
  },
  {
    id: 'qwm-seejam-001',
    source: {
      kind: 'url',
      ref: 'https://soundcloud.com/stefan-busse-860671300/jam-am-see-with-josh-and-cavindra',
      extractedEssence:
        'Live/Jam-Session am See mit Josh und Cavindra (SoundCloud-Track von stefan-busse-860671300); Audio-Details nicht offen ausgelesen, daher auf Titel-Anker und See/Jam-Kontrast gebaut.',
    },
    soundSpec: {
      channelId: 'ch-01-technofreude',
      bpm: 126,
      styleTags: [
        'dry berlin techno',
        'hypnotic deep groove',
        'open water space',
        'analog percussion',
        'no vocal kitsch',
        'clean dynamic headroom',
      ],
      toneSequence: [3, null, 7, 20, 4, 8, 13, 25, 3, 21, 10, 14, 2, 11, 22, 26],
      cutEdgeNote:
        '126 BPM sauber unter der 150-BPM-Übersteuerungsgrenze; offener See-Raum mit trockenen Klicks und kontrollierter Scherung.',
    },
    lyricsPack: {
      mode: 'cues',
      voiceEnabled: false,
      cues: [
        '[ID] JAM AM SEE // JOSH · CAVINDRA',
        '[GRID] 126 BPM // WASSER & TROCKENER TAKT',
        '[CUT] KEIN KITSCH // NUR IMPULS',
        '[END] SEE-SESSION // MARKER GESETZT',
      ],
      structuredLyrics:
        '[INTRO]\nAm See. Klares Wasser.\nDer Jam läuft an.\n\n[GROOVE]\nJosh und Cavindra im Raster.\nTrockener Kick. Offener Raum.\n\n[BREAK]\nKante ziehen. Kein Gejaule.\nNur Druck und Linie.\n\n[OUTRO]\nAm See. Fertig.',
      generatorPrompt:
        '126 BPM, dry hypnotic Berlin techno and deep groove, open space, crisp dry percussion, warm sub bass, subtle metallic accents, no cheesy vocals, no melodic melodrama, clean mix',
    },
  },
  {
    id: 'qwm-hitme-001',
    source: {
      kind: 'url',
      ref: 'https://hit-me.media/',
      extractedEssence:
        'DIY-Web-Zine und Audio/Visual-Toolbox (Public-Löten, Hydra Livevisuals, Open Decks) mit roher Subkultur-Parole: UP! HARDER. IN-THE-FACE.',
    },
    soundSpec: {
      channelId: 'ch-02-schnittkante',
      bpm: 134,
      styleTags: [
        'dry berlin underground techno',
        'raw DIY modular synth',
        'punchy TR-909 kick',
        'metallic clicks',
        'no pop vocals',
        'no melodic kitsch',
      ],
      toneSequence: [1, 9, 13, 10, 2, 11, 16, 25, 1, 9, 15, 12, 5, 14, 18, 29],
      cutEdgeNote:
        'Trockener 134-BPM-Vorwärtsdrang mit harten Saw-Scherungen (T13–T18) wie beim Public-Löten; kein Hall-Matsch.',
    },
    lyricsPack: {
      mode: 'cues',
      voiceEnabled: false,
      cues: [
        '[ID] FREQUENZ HIT-ME // PUBLIC-LÖTEN AKTIV',
        '[CUT] ROT #CC0000 · PINK #FF9889 · TEAL #0071AB',
        '[PEAK] ONE MORE TIME — HARDER — IN THE FACE',
        '[END] OPEN DECKS CLOSED // SYSTEM STEHT',
      ],
      structuredLyrics:
        '[INTRO]\nPublic-Löten. Schaltung steht.\nKein Filter. Keine Show.\n\n[DROP]\nRot. Pink. Teal.\nHart auf Raster. Voll im Takt.\nOne more time — harder — in the face.\n\n[BREAK]\nHydra flackert. Zine im Netz.\nSchnittkante zieht.\n\n[OUTRO]\nOpen Decks aus. Fertig.',
      generatorPrompt:
        '134 BPM, raw dry Berlin underground techno, DIY modular electronics, punchy analog kick, crisp metallic hi-hat clicks, gritty sawtooth stabs, minimal robotic German spoken cues, zero singing, zero lush pads, tight club mix',
    },
  },
];

export function resolveChannelForId(
  channels: RadioChannel[],
  rawChannelId: string
): RadioChannel | undefined {
  if (!channels.length) return undefined;
  const exact = channels.find((c) => c.id === rawChannelId);
  if (exact) return exact;

  const norm = rawChannelId.toLowerCase().trim();
  if (norm.includes('techno') || norm.startsWith('ch-01')) {
    return channels.find((c) => c.id === 'berliner-technofreude') ?? channels[0];
  }
  if (norm.includes('schnittkante') || norm.includes('quwanten') || norm.startsWith('ch-02')) {
    return channels.find((c) => c.id === 'quwantenmatthe-schnittkante') ?? channels[1] ?? channels[0];
  }
  if (norm.includes('triphop') || norm.includes('keller') || norm.startsWith('ch-03')) {
    return channels.find((c) => c.id === 'triphop-keller') ?? channels[2] ?? channels[0];
  }
  if (norm.includes('ska') || norm.includes('hugo') || norm.includes('bruch') || norm.startsWith('ch-04')) {
    return channels.find((c) => c.id === 'ska-hugo-bruch') ?? channels[3] ?? channels[0];
  }
  return channels[0];
}

const VALID_KINDS = new Set<InputSourceKind>(['photo', 'url', 'notebook', 'topic']);
const VALID_MODES = new Set<LyricMode>(['off', 'cues', 'kuno-lyrics']);

export function parseAndNormalizeUniversalItemJson(rawJson: string): UniversalRadioItem {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Ungültiges JSON-Format. Bitte vollständiges UniversalRadioItem-Objekt einfügen.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('JSON muss ein UniversalRadioItem-Objekt sein.');
  }

  const obj = parsed as Record<string, unknown>;
  const source = (obj.source ?? {}) as Record<string, unknown>;
  const soundSpec = (obj.soundSpec ?? {}) as Record<string, unknown>;
  const lyricsPack = (obj.lyricsPack ?? {}) as Record<string, unknown>;

  const kindRaw = String(source.kind ?? 'topic').trim() as InputSourceKind;
  const kind: InputSourceKind = VALID_KINDS.has(kindRaw) ? kindRaw : 'topic';
  const ref = String(source.ref ?? '').trim();
  const extractedEssence = String(source.extractedEssence ?? '').trim();
  if (!ref || !extractedEssence) {
    throw new Error('JSON benötigt source.ref und source.extractedEssence.');
  }

  const rawSeq = Array.isArray(soundSpec.toneSequence) ? soundSpec.toneSequence : [];
  if (rawSeq.length === 0) {
    throw new Error('JSON benötigt soundSpec.toneSequence (Array aus T01..T30 oder null).');
  }
  const toneSequence: (number | null)[] = Array.from({ length: 16 }, (_, idx) => {
    const rawVal = rawSeq[idx % rawSeq.length];
    if (rawVal === null || rawVal === undefined) return null;
    const val = Number(rawVal);
    return Number.isFinite(val) ? Math.max(1, Math.min(30, Math.round(val))) : null;
  });

  const bpmNum = Number(soundSpec.bpm ?? 128);
  const bpm = Number.isFinite(bpmNum) ? Math.max(60, Math.min(180, Math.round(bpmNum))) : 128;

  const modeRaw = String(lyricsPack.mode ?? 'cues').trim() as LyricMode;
  const mode: LyricMode = VALID_MODES.has(modeRaw) ? modeRaw : 'cues';

  const structuredLyrics =
    typeof lyricsPack.structuredLyrics === 'string' && lyricsPack.structuredLyrics.trim()
      ? lyricsPack.structuredLyrics.trim()
      : undefined;

  return {
    id: String(obj.id ?? '').trim() || `uri-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    source: {
      kind,
      ref,
      extractedEssence,
    },
    soundSpec: {
      channelId: String(soundSpec.channelId ?? 'quwantenmatthe-schnittkante').trim(),
      bpm,
      styleTags: Array.isArray(soundSpec.styleTags)
        ? soundSpec.styleTags.map((t) => String(t).trim()).filter(Boolean)
        : [],
      toneSequence,
      cutEdgeNote: String(soundSpec.cutEdgeNote ?? '').trim() || 'Trockene Schnittkante.',
    },
    lyricsPack: {
      mode,
      voiceEnabled: Boolean(lyricsPack.voiceEnabled),
      cues: Array.isArray(lyricsPack.cues)
        ? lyricsPack.cues.map((c) => String(c).trim()).filter(Boolean)
        : [],
      ...(structuredLyrics ? { structuredLyrics } : {}),
      generatorPrompt: String(lyricsPack.generatorPrompt ?? '').trim(),
    },
  };
}
