# HerrQünstla // JAM → A TRACK → PRODUCE → RADIO / SOCIAL

- **Optional `JAM MIC`**: Browserfreigabe erforderlich. Mikrofon / Audiointerface wird ausschließlich in den Recorder geroutet (nie auf die Lautsprecher, kein Feedback). Stop oder `dispose()` gibt den Mic-Stream sofort wieder frei.
- **REC → Stop → Werk**: Liefert `Master` (WAV bzw. natives Browser-Audio), `PRODUCE / ZIP` (Inhaltserzeugte `jam-<sha256>` Werk-ID, `master.<ext>`, `release.json`, optional `lyrics.txt` & Cover), `Ins Deck` (lokale IndexedDB-Sicherung mit Rücklese-Prüfung) sowie `A MIX` (4-Spur-Status + Sequenz) und `A VIDEO` (lokaler `.webm`-Render aus Cover, Pegel-Spektrum, Metadaten und Audio-Master).
- **Ehrlicher Kanalstatus**:
  - `Radio (Lokal)`: Direkt aktiv über Deck, Crossfade, Station-Cue-Ticker und IndexedDB.
  - `Twitch`, `SoundCloud`, `YouTube`: Als anschließbare Ausgabekanäle geführt, aktuell ehrlich als **NICHT VERBUNDEN** markiert (keine konfigurierten OAuth-Tokens/Stream-Keys); liefern echte lokale Export-Pakete (Audio-Master, `.webm`-Video, Titel/Tags/Cues) für den manuellen Upload oder OBS.
  - `Social Media`: Entwurf-Export (Clipboard-Text mit Werk-ID, Cues, Generator-Prompt + Medien-Download).
- **Voraussetzungen im Browser**: HTTPS oder `localhost`, `MediaRecorder`, Web Audio API, Web Crypto API (`crypto.subtle`), optional `getUserMedia`. ZIP-Limit 200 MiB (für größere Aufnahmen Master einzeln laden).
- **Verifikation**: `node --experimental-strip-types --test tests/jam-release.test.mjs`, `npm run lint`, `npm run build`.
