# Claude Handover — `^GEM-SYNTHESE · MIXxx × djay × DJ.Studio`

Stand: Integration von GitHub `main` inklusive Build-Fix **`675a230`** (`"esbuild": "^0.28.0"`) sowie Ausbau zu einer Dual-Deck-DJ- und Radio-Produktionsumgebung bei Erhalt aller bestehenden Werkzeuge hinter der Expertenebene.

---

## 1. Architektur-Überblick (Was wurde implementiert)

### 1.1 Reduzierte Hauptoberfläche (`src/App.tsx`)
Die Oberfläche bündelt alle Arbeitsabläufe in drei klare Modi plus eine zuschaltbare Expertenebene:
- **`LISTEN`**: Konstruktivistisches Webradio (`ChannelSelector`, `DeckControls` ohne REC-Überfrachtung solange `EXPERTE: AUS`, `CoverDisplay`, `StationCueTicker`).
- **`JAM`**: Dual-Deck-DJ-Cockpit (`DualDeckConsole`, `AsciiSpectrumVisualizer`, `StationCueTicker`). Radio-Auto-Advance ist während `JAM` über `engine.setRadioAutoAdvanceEnabled(false)` deaktiviert, sodass Deck A & Deck B vollständig unter Kontrolle des DJs bleiben.
- **`PRODUCE`**: Direktaufnahme (`REC` + `JAM MIC`), `DropZoneUploader`, `ProductionStudioBar` (`RADIO`, `A TRACK`, `A MIX`, `A VIDEO`) und `Universal-Signal-Studio`.
- **`EXPERTE` (`AN / AUS`)**: Zuschaltbare Schublade unterhalb der aktiven Arbeitsfläche mit Ziel-Deck-Schalter (`DECK A | DECK B`), `VOLLSPEKTRUM`-Schalter, `DjSpurMixer` (`CORE / GRID / SHEAR / PULSE`), `ToneMatrix30` (`T01–T30` & `+++30`) sowie Drag-&-Drop / Universal-Input außerhalb von `PRODUCE`.

### 1.2 Dual-Deck-Audio-Engine (`src/audio/RadioAudioEngine.ts` + `src/utils/djTransitions.ts`)
Jedes Deck (`decks.A`, `decks.B`) besitzt einen eigenen Web-Audio-Signalpfad:
```text
[Synth Lanes: core/grid/shear/pulse] -> shaper (WaveShaper) ─┐
[AudioBufferSourceNode (playbackRate = bpm/nativeBpm)] ──────┴─> eqLow -> eqMid -> eqHigh -> filter (LPF/HPF)
                                                                       ├─> gainNode (deck.volume * crossfaderGain) -> Master DSP -> analyser -> speakers & recordDest
                                                                       └─> pflGain (Pre-Fader Cue) -> analyser -> speakers (bypasses recordDest!)
```
- **EQ & Bipolares Filter**: `eqNormalizedToDb` (`0..0.02` = `-26 dB` Kill, `0.5` = `0 dB`, `1.0` = `+6 dB`), `computeBipolarFilterParams` (`0.46..0.54` Bypass, `<0.46` LPF `140 Hz..14 kHz`, `>0.54` HPF `60 Hz..6.5 kHz`).
- **Crossfader-Kurven**: `smooth` (Equal-Power `cos/sin`) und `cut` (hartes Einsetzen am Rand, voller Pegel durch die Mitte).
- **CUE & PFL**: `SET` speichert den Cue-Marker (`cuePointSec`); Gedrückthalten von `CUE` startet Playback ab `cuePointSec`, Loslassen springt zurück auf `cuePointSec` und pausiert; `PFL` schaltet Pre-Fader-Vorhören direkt auf den Abhör-Bus unter Umgehung von `recordDest`.
- **SYNC**: Gleichen von Ziel-BPM (`setDeckBpm`) und Sub-Beat-Phase (`computeSyncedPhaseOffsetSec`) bei laufendem Master-Deck.
- **Taktgesteuerte Auto-Übergänge (`DJ.Studio`)**: `startAutoTransition(fromDeck, style, bars)` wartet bis zum nächsten Beat des Quell-Decks, synchronisiert das Ziel-BPM, startet das Ziel-Deck ab seinem Cue-Punkt und interpoliert über `2 / 4 / 8 TAKTE` mit den Profilen `blend`, `bass-swap` (Low-EQ-Swap bei Progress `0.5`) oder `filter-drop` (HPF-Spannung auf dem Ausgang + LPF-Öffnung auf dem Eingang).

### 1.3 Geänderte & neue Dateien
- `package.json` — `"esbuild": "^0.28.0"` (aus GitHub-Commit `675a230` übernommen)
- `src/types/radio.ts` — Typen `AppMode`, `DeckId`, `DeckEqState`, `CrossfaderCurve`, `TransitionStyle`, `TransitionBars`, `DeckSnapshot`, `AutoTransitionSnapshot`
- `src/utils/djTransitions.ts` — reine DSP-, Beat-Phase- und Übergangs-Mathematik (node-testbar)
- `src/audio/RadioAudioEngine.ts` — Dual-Deck-Engine mit rückwärtskompatibler Radio-API (`playTrack`, `pause`, `resume`, `seek`) + Deck-API (`loadDeckTrack`, `toggleDeckPlay`, `setDeckEq`, `setDeckCuePoint`, `jumpDeckToCue`, `setDeckPfl`, `syncDeck`, `startAutoTransition`)
- `src/components/DualDeckConsole.tsx` — 3-Spalten-DJ-Cockpit (Deck A | Mixer/Auto-Übergänge/REC | Deck B)
- `src/components/DeckControls.tsx` — optionales `showRecordingControls` für reduzierten `LISTEN`-Modus
- `src/App.tsx` — Modus-Umschaltung `LISTEN / JAM / PRODUCE` + `EXPERTE`-Schublade + Deck-A/B-Bindings
- `tests/dj-engine.test.mjs` — Unit-Tests für Crossfader, EQ, Filter, Phase-SYNC und Auto-Übergänge

---

## 2. Punkte für Claudes unabhängige Gegenprüfung & technische Vertiefung

1. **Echte Audio-Buffer-BPM-Erkennung (Onset / Autokorrelation)**:
   Aktuell nutzen hochgeladene `.mp3`/`.wav`-Dateien in `handleFilesAccepted` den Fallback `bpmOverride ?? activeTrack?.bpm ?? 128` als `nativeBpm`. Für echtes `SYNC` zwischen zwei beliebigen MP3s sollte bei `decodeAudioData` (OfflineAudioContext + Bandpass + Energie-Autokorrelation) `nativeBpm` automatisch geschätzt und ins `RadioTrack.bpm` geschrieben werden.
2. **Echte Web-Audio- & Browser-E2E-Verifikation**:
   Unit-Tests decken derzeit `djTransitions.ts` und `jamRelease.ts` ab; ein Headless-Chromium/Playwright-Smoketest sollte echte Web-Audio-Node-Zustände, `AudioContext.resume()`, PFL-vs.-REC-Trennung, `CUE`-Hold-Release und `AUTO A → B`-Completion im DOM + Audio-Output prüfen.
3. **Echte Mehrkanal-/Kopfhörer-Trennung (`AudioContext.setSinkId`)**:
   In Browsern bleibt Stereo-Output standardmäßig auf demselben Ausgabegerät, sodass `pflGain` zwar `recordDest` sauber umgeht, aber auf demselben Lautsprecher-Paar wie Master landet. Ein optionaler zweiter `AudioContext` mit `setSinkId()` (falls vom Browser/OS unterstützt) oder Split-Mono-Cue-Option (Links = PFL, Rechts = Master) wäre der nächste echte Hardware-DJ-Schritt.
4. **Live-Wellenform / Cue-Marker-Visualisierung auf Deck A & B**:
   Für Audio-Buffer könnte ein kleines Bauhaus-Canvas (`#111110` / `#E13B22` / `#D98218`) die Amplitude samt `CUE`-Marker-Linie und Playhead zeichnen, um taktsicheres manuelles Cueing bei MP3s zu erleichtern.
5. **Persistenz des Dual-Deck-Zustands**:
   Aktuell bleiben aktive Kanal-Tracks, Custom Covers, Uploads und Universal-Items in `localStorage`/`IndexedDB`; optional können geladene Deck-A/B-Track-IDs, `cuePointSec` pro Track und `crossfaderCurve` ebenfalls lokal persistiert werden.
6. **Prüfung auf Timer-/Race-Conditions**:
   Unabhängig prüfen: schnelle Wechsel zwischen `LISTEN` ↔ `JAM`, mehrmaliges Klicken auf `AUTO A → B` / `STOPP`, sowie Abbruch von `loadDeckTrack` über `loadToken` + `AbortController`.

---

## 3. GitHub-Sync-Status (ehrlicher Blocker)
- Upstream-Stand `MrYueHang/Remix-LICHTREICH-QUWANTENMATTHE-RADIO` inklusive Build-Fix **`675a230`** ist in diesem Workspace integriert.
- Im Container-Workspace existiert **kein `.git`-Verzeichnis und kein GitHub-Push-Token**; ein automatischer `git push` nach GitHub ist aus der Sandbox heraus technisch nicht möglich und muss lokal über Git bzw. den AI-Studio-GitHub-Sync erfolgen.
