# HerrQünstla // LICHTREICH × QUWANTENMATTHE RADIO

Live-Webradio, 30-Ton-Matrix (`T01–T30` + `+++30`), 4-Spur-Mixer (`CORE / GRID / SHEAR / PULSE`), Vollspektrum-Analyzer und lokales Produktions-Studio (`ANY INPUT → JAM → REC → A TRACK → PRODUCE → RADIO / SOCIAL`) direkt im Browser.

---

## Welchen Link weitergeben?

- **Zum Weitergeben (Just Click & Listen):**
  `https://ais-pre-rewzcrh3qik7hcddkdhgak-148598038525.europe-west2.run.app`
  Das ist die geteilte App-URL für Freunde, Hörer und Live-Sessions (läuft komplett inkl. Radio-Engine und `/api/synthesize-radio-item`).
- **Nur für dich beim Entwickeln (`.dev`-Vorschau):**
  `https://ais-dev-rewzcrh3qik7hcddkdhgak-148598038525.europe-west2.run.app`
- **GitHub-Repository:**
  `https://github.com/MrYueHang/Remix-LICHTREICH-QUWANTENMATTHE-RADIO`
  *(Hinweis: Reines GitHub Pages liefert nur statisches HTML/JS ohne Node-Backend – für das Universal-Signal-Studio `/api/synthesize-radio-item` braucht die App den Express-Server `server.ts` bzw. die geteilte App-URL oben.)*

---

## Sofort loslegen (Just Listen & Jam)

1. **Kanal wählen & Start drücken**: `FM 128.0 TECHNOFREUDE`, `FM 134.0 SCHNITTKANTE`, `FM 96.4 TRIP-HOP BREAK` oder `FM 112.0 SKA-BRUCH`.
2. **Mixer & Grooves kombinieren**: Im **4-Spur-Mixer** zwischen `AUTO`, `TECHNO`, `INDUSTRIAL`, `TRIP-HOP`, `HIP-HOP` und `SKA-BRUCH` umschalten, Steigerung (`1–4`), Drive und `VOLLSPEKTRUM` (`32 Hz–16 kHz`) direkt live drehen.
3. **30-Ton-Bank & `+++30`**: In der Matrix eigene 16er- oder 30er-Ketten (`T01–T30`) klicken/editieren oder Audio/Bilder per Drag & Drop ins Deck ziehen.
4. **Universal-Input**: URL (z. B. SoundCloud, Web-Zine), Foto, Notebook oder Thema einspeisen → erzeugt Sound-Spec, Kette, Funk-Cues/Lyrics und Generator-Prompt.
5. **Aufnehmen & Produzieren (`REC` → `HerrQünstla Produktions-Hub`)**:
   - Optional `JAM MIC` zuschalten (routed nur in die Aufnahme, kein Lautsprecher-Feedback).
   - `REC` → Stop erzeugt `Master` (WAV/Audio) + stabile SHA-256-Werk-ID (`jam-<sha256>`).
   - Daraus direkt **4 Ausgaben desselben Werks** erzeugen: `RADIO` (ins Deck/Rotation), `A TRACK` (Release-ZIP), `A MIX` (4-Spur-Session-ZIP + JSON-Re-Import) oder `A VIDEO` (lokales `.webm` mit Cover & Live-Spektrum).

---

## Lokal starten & prüfen

```bash
npm install
npm run dev       # Startet Express + Vite auf http://localhost:3000
```

Optionale Umgebungsvariablen (siehe `.env.example`, niemals Secrets ins Repo committen):
- `GEMINI_API_KEY`: Für KI-Extraktion in `/api/synthesize-radio-item` (ohne Key bleibt die deterministische Basis-Synthese/Radio-Engine voll nutzbar).
- `APP_URL`: Öffentliche Basis-URL der Instanz.

Tests, TypeScript-Check & Produktions-Build:

```bash
npm test          # Node-Testsuite (tests/jam-release.test.mjs)
npm run lint      # tsc --noEmit
npm run build     # Vite Produktions-Bundle in dist/
npm start         # Produktiver Serverstart via server.ts
```

Details zu Aufnahme, Release-ZIP, Video-Export und dem ehrlichen Status externer Plattformen (`Twitch`, `SoundCloud`, `YouTube` = `NICHT VERBUNDEN` ohne OAuth/Stream-Key, daher lokale Export-Pakete) stehen in [`docs/jam-production.md`](docs/jam-production.md).
