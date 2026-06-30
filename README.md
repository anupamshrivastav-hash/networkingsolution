# Wingman — offline-first B2B event networking assistant

Phase 1 (this commit): the offline capture core.

- Expo (React Native + TypeScript) app.
- Local SQLite (`expo-sqlite`) stores `events`, `contacts`, and a `sync_queue` table.
- Single capture screen: scan a LinkedIn QR, snap a business card photo, hold-to-record a
  voice memo to yourself, or fall back to quick tags + text — all fully offline.
- Saving writes one bundled `contacts` row (never loose, unlinked artifacts) and enqueues a
  sync job; no network call is ever in the save path.
- Photos and audio are copied into permanent app storage (`expo-file-system`) so they survive
  app restarts; only their paths are stored in SQLite.

## Run

```bash
npm install
npm run start   # then open in Expo Go, or `npm run android` / `npm run ios`
```

Try it in airplane mode: create an event, capture several contacts with QR + photo + voice,
then kill and reopen the app — all captures and assets persist.

## What's not built yet

Phases 2-5 from the spec (backend sync, AI enrichment, the Event Review screen, host-mode
polish) are not implemented yet. The `sync_queue` table and `enqueueSyncJob` call exist so
Phase 2 has a queue to drain, but nothing reads from it or talks to the network yet.
