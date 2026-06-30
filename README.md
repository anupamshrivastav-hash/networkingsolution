# Wingman — offline-first B2B event networking assistant

## Phase 1: offline capture core

- Expo (React Native + TypeScript) app.
- Local SQLite (`expo-sqlite`) stores `events`, `contacts`, and a `sync_queue` table.
- Single capture screen: scan a LinkedIn QR, snap a business card photo, hold-to-record a
  voice memo to yourself, or fall back to quick tags + text — all fully offline.
- Saving writes one bundled `contacts` row (never loose, unlinked artifacts) and enqueues a
  sync job; no network call is ever in the save path.
- Photos and audio are copied into permanent app storage (`expo-file-system`) so they survive
  app restarts; only their paths are stored in SQLite.

## Phase 2: backend + resilient sync

- `supabase/migrations/0001_init.sql` defines the cloud schema: `events` + `contacts` mirror
  tables with row-level security scoped to the signed-in user, plus private storage buckets
  for card photos and voice memos.
- The app signs in anonymously per device (`src/config/supabaseClient.ts`) so RLS has an
  `owner_id` to scope to; swappable for real accounts later without touching sync code.
- `src/sync/syncWorker.ts` drains `sync_queue` in the background: every 20s, and immediately
  on network reconnect (`@react-native-community/netinfo`). It is the only thing that talks
  to Supabase — capture never does.
- `src/sync/supabaseSyncProvider.ts` does the actual work per job: upsert the contact row
  (idempotent on the client-generated uuid), then upload any local photo/audio to a
  deterministic per-contact storage path (`upsert: true`, so a retried upload after a dropped
  connection overwrites rather than duplicates), then update the row with asset URLs.
- Failures use exponential backoff with jitter (`src/db/syncQueue.ts`); after 8 attempts a job
  stops being auto-retried and the contact's `sync_status` becomes `failed`, surfaced in the
  capture screen with a manual "Retry sync" button.
- Conflict policy: server enrichment fields (Phase 3) are never touched by sync — sync only
  ever writes the raw capture fields client-side and asset URLs, per §8.

### Backend setup

1. Create a Supabase project and run `supabase/migrations/0001_init.sql` against it (via the
   SQL editor or `supabase db push`).
2. Enable anonymous sign-ins for the project (Authentication → Providers → Anonymous).
3. Copy `.env.example` to `.env` and fill in `EXPO_PUBLIC_SUPABASE_URL` /
   `EXPO_PUBLIC_SUPABASE_ANON_KEY` from the project's API settings.

Without a `.env`, the app still works fully offline — `isSupabaseConfigured()` makes the sync
worker a no-op rather than erroring.

## Run

```bash
npm install
npm run start   # then open in Expo Go, or `npm run android` / `npm run ios`
```

Try it in airplane mode: create an event, capture several contacts with QR + photo + voice,
then kill and reopen the app — all captures and assets persist. Turn network back on and the
sync badge in the capture screen counts down as the background worker drains the queue.

## What's not built yet

Phases 3-5 from the spec (AI enrichment pipeline, the Event Review screen, host-mode polish)
are not implemented yet. The cloud schema already has the enrichment columns Phase 3 will
populate (`name`, `company`, `transcript`, `draft_message`, etc.), left untouched by sync.

Known gap vs. spec: asset uploads are retry-safe and idempotent but not true byte-range
resumable uploads — a dropped connection mid-upload restarts that file from scratch on the
next attempt rather than resuming mid-stream.
