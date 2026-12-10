# Übergabe-Checkliste: LICHTREICH // QUWANTENMATTHE RADIO

## 1. Codex (Integration in `lichtreich.info` / Subdomain)
- [ ] Build erzeugen (`npm run build`) und `dist/` auf `radio.lichtreich.info` (oder `/radio/` Subpfad mit passendem `base` in `vite.config.ts`) deployen.
- [ ] Echte `.mp3`/`.wav`-Dateien in `public/audio/` ablegen und Pfade in `public/radio-manifest.json` verifizieren (MIME-Type `audio/mpeg` / `audio/wav`, CORS-Header falls externes CDN genutzt wird).
- [ ] HTTPS aktivieren, damit Web Audio API und optionaler Media-Session-Support auf Mobilgeräten sauber laufen.

## 2. Gemini (Manifest- & Cue-Check)
- [ ] `public/radio-manifest.json` gegen Schema prüfen: eindeutige `id`, valide Frequenzen (`124.0`, `128.8`, `085.0`, `128.4`), realistische `bpm` & `durationSec`, gültige Cover-Pfade.
- [ ] Station-Cues (`stationCue`) und Track-Cues (`cue`) auf prägnanten Underground-Tonfall und fehlerfreie deutsche TTS-Aussprache (inkl. Zahlen/Frequenzen wie „eins zwei vier Komma null“) prüfen.

## 3. Ollama (Lokale Track-Metadaten-Pflege)
- [ ] Lokales Skript/Prompt nutzen, um neue `.mp3`/`.wav`-Dateien im Audio-Ordner zu scannen (Dateiname, Länge via `ffprobe`, BPM-Tag) und automatisch neue Track-Einträge im Format von `public/radio-manifest.json` zu generieren.
- [ ] Cover-Zuordnung pro Kanal (`berliner-technofreude`, `quwantenmatthe-schnittkante`, `triphop-keller`, `ska-hugo-bruch`) validieren, bevor das aktualisierte Manifest committet wird.

## 4. Claude (Technische Vertiefung & Unabhängige Gegenprüfung)
- [ ] Siehe ausführliche Architektur- & Audit-Übergabe in [`docs/handover-claude.md`](docs/handover-claude.md).
- [ ] Fokus: Echte Web-Audio-/Playwright-E2E-Verifikation der Dual-Deck-Engine (`RadioAudioEngine.ts`), echte Beat-Onset-/BPM-Erkennung für hochgeladene `.mp3`/`.wav`-Puffer, optionales Multi-Device-PFL-Routing (`AudioContext.setSinkId`) und Canvas-Wellenform-Rendering in `DualDeckConsole.tsx`.
