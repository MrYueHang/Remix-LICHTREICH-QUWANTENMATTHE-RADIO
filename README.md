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

## Sofort loslegen (LISTEN / JAM / PRODUCE + EXPERTE)

1. **`LISTEN` (Radio-Modus)**: Kanal wählen (`FM 128.0 TECHNOFREUDE`, `FM 134.0 SCHNITTKANTE`, `FM 96.4 TRIP-HOP BREAK`, `FM 112.0 SKA-BRUCH`) und direkt abspielen — reduzierte Sendebühne mit nahtlosem Deck-Crossfade.
2. **`JAM` (Mixxx × djay × DJ.Studio Dual-Deck Cockpit)**:
   - Zwei echte, unabhängige Decks (**Deck A** & **Deck B**) mit eigenem Kanal-Track-Picker, BPM-Pitch, `SYNC` (Tempo & Beat-Phase), `SET`/`CUE`-Vorhörpunkt und `PFL` (Pre-Fader-Cue ohne Leck in die Aufnahme).
   - **3-Band EQ (`HIGH / MID / LOW` mit Klick-Kill) + Bipolares Filter (`LPF / HPF`)** pro Deck sowie Crossfader (`SMOOTH` Equal-Power vs. `CUT`).
   - **Taktgesteuerte Auto-Übergänge (`AUTO A → B` / `AUTO B → A`)**: `BLEND`, `BASS-SWAP` oder `FILTER-DROP` über `2 / 4 / 8 TAKTE` mit Live-Beat-Countdown.
3. **`EXPERTE`-Ebene (jederzeit zuschaltbar)**: Enthält den 4-Spur-Mixer (`CORE / GRID / SHEAR / PULSE`), Grooves (`AUTO / TECHNO / INDUSTRIAL / TRIP-HOP / HIP-HOP / SKA-BRUCH`), die **30-Ton-Matrix (`T01–T30` & `+++30`)**, **Vollspektrum-Master** sowie Drag-&-Drop- und Universal-Input-Zugriff direkt auf das fokussierte Deck (`A` oder `B`).
4. **`PRODUCE` (`ANY INPUT → REC → A TRACK / A MIX / A VIDEO`)**:
   - URL (z. B. SoundCloud), Foto, Notebook oder Thema einspeisen → erzeugt Sound-Spec, Kette, Funk-Cues/Lyrics und Generator-Prompt.
   - `REC` + optional `JAM MIC` erzeugt `Master` + stabile SHA-256-Werk-ID (`jam-<sha256>`) und daraus `RADIO`, `A TRACK` (Release-ZIP), `A MIX` (4-Spur-Session) oder `A VIDEO` (`.webm`).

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
