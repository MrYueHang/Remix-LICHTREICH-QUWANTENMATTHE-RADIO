# JAM → A TRACK (local production candidate)
- Optional JAM MIC: browser permission, microphone/audio interface routed to recording only, not speakers. Deck master remains audible. Stop/dispose releases mic.
- REC → stop → Master (native audio or WAV) / PRODUCE ZIP (audio + release.json) / Ins Deck (local IndexedDB, SHA-256 identity). The ZIP is a private draft, not a publication.
- Local SHA-256 is provisional work identity; central registry reconciliation and real ownership/rights verification still required. No cloud synchronization, live broadcasting, publishing, external platform keys or AI-provider calls added here.
- Browser prerequisites: HTTPS or localhost, MediaRecorder, Web Audio, Web Crypto, optional microphone permissions. ZIP limit 200 MiB; for larger recordings download master separately.
- Test: node --experimental-strip-types --test tests/jam-release.test.mjs ; npm run lint ; npm run build. Manual: deck-only and mic recording; permission refusal; mic release after stop; repeated Ins Deck; inspect ZIP; reload; Safari/Chrome mobile. 
