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
- Events sync too (`syncEvent`), always before their contacts (creation-order FIFO queue, plus
  `syncContact` defensively re-upserts the parent event first) — the cloud `contacts` table has
  a foreign key on `event_id`, so a contact can never be upserted before its event exists.

### Backend setup

1. Create a Supabase project and run `supabase/migrations/0001_init.sql` against it (via the
   SQL editor or `supabase db push`).
2. Enable anonymous sign-ins for the project (Authentication → Providers → Anonymous).
3. Copy `.env.example` to `.env` and fill in `EXPO_PUBLIC_SUPABASE_URL` /
   `EXPO_PUBLIC_SUPABASE_ANON_KEY` from the project's API settings.

Without a `.env`, the app still works fully offline — `isSupabaseConfigured()` makes the sync
worker a no-op rather than erroring.

## Phase 3: cloud enrichment pipeline

Runs entirely server-side as a Supabase Edge Function (Deno), never in the app:

- `supabase/functions/_shared/transcriptionProvider.ts` — `TranscriptionProvider` interface;
  the only implementation is OpenAI Whisper, swappable per §5/§13.
- `supabase/functions/_shared/llmProvider.ts` — `LLMProvider` interface backed by
  `claude-sonnet-4-6`. Three calls: card extraction (vision), context structuring, and
  follow-up drafting. Every prompt explicitly forbids inventing facts not present in the
  inputs — unknown fields must come back `null`, not guessed (§9).
- `supabase/functions/enrich-contact/index.ts` — orchestrates the pipeline for one contact:
  transcribe → extract card → structure context → draft follow-up → write back. Each model
  call is JSON-schema-validated (`_shared/types.ts`) with one retry on parse failure; if it
  still doesn't validate, the field set stays `null` and the contact's `enrichment_status`
  becomes `needs_review` rather than failing the whole contact. A failure that throws (e.g.
  a missing asset) marks the contact `failed` instead, distinct from `needs_review`.
- `supabase/migrations/0002_enrichment_trigger.sql` — a Postgres trigger (via `pg_net`) that
  fires the edge function asynchronously whenever a contact's `card_photo_url` or
  `voice_memo_url` changes, so enrichment starts the moment Phase 2's sync finishes uploading
  — without slowing down that upsert.

### Enrichment setup

1. Deploy the function with JWT verification off, since the Postgres trigger sends a shared
   secret rather than a user JWT: `supabase functions deploy enrich-contact --no-verify-jwt`.
2. Set its secrets: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` (or swap in another
   `TranscriptionProvider`), and `EDGE_FUNCTION_SECRET` (any random string). `SUPABASE_URL`/
   `SUPABASE_SERVICE_ROLE_KEY` are injected automatically.
3. Run `supabase/migrations/0002_enrichment_trigger.sql`, then set the two `app.settings.*`
   values it documents — `edge_function_base_url` (the function's URL) and
   `edge_function_secret` (the same value as `EDGE_FUNCTION_SECRET` above).

## Phase 4: Event Review screen

- `src/cloud/contactsApi.ts` reads enriched contacts straight from Supabase (enrichment is
  server-only and never mirrored into local SQLite) and writes review-state updates (approve,
  status, priority, edited draft).
- `src/screens/EventReviewScreen.tsx` — the payoff screen (§10): contacts sorted by
  `follow_up_priority` (nulls last), each card showing name/company, what stood out, help
  area, suggested next action, and the drafted message. Per contact: approve & copy draft to
  clipboard, edit the draft inline, re-rank priority with a 1-5 dot picker, mark done, or
  snooze 7 days. A search box filters by name/company/tag/topic; status chips filter
  open/done/snoozed. A header summary shows people met / high-priority count / partnership
  leads, computed client-side from the same fetched list.
- Reachable from the capture screen via "Review this event's contacts"; sending stays manual
  (copy to clipboard) per §10 — no auto-send in v1.

## Run

```bash
npm install
npm run start   # then open in Expo Go, or `npm run android` / `npm run ios`
```

Try it in airplane mode: create an event, capture several contacts with QR + photo + voice,
then kill and reopen the app — all captures and assets persist. Turn network back on and the
sync badge in the capture screen counts down as the background worker drains the queue. Once
enrichment finishes server-side, open "Review this event's contacts" to triage and copy drafts.

## Phase 5: polish — host mode, settings, onboarding

- `src/screens/CaptureScreen.tsx` now shows a different quick-tag set for host events
  (`interested`, `just browsing`, `send pricing`, `book demo`, `investor`) versus visitor
  events (`hot lead`, `partner`, `vendor`, `follow up next week`), since hosting one booth
  means rapidly triaging many strangers rather than tracking a handful of targeted contacts.
- `src/screens/SettingsScreen.tsx` — a new screen (linked from `EventSelectScreen`) showing
  whether Supabase sync is configured, global sync-status counts across every event
  (`getGlobalSyncStatusCounts` in `src/db/contacts.ts`), a "Retry all failed syncs" button, and
  the app version via `expo-constants`.
- `src/screens/OnboardingScreen.tsx` — a three-step explainer (capture offline → one bundled
  record → enrichment happens later on wifi) shown once on first launch, gated by an
  `AsyncStorage` flag (`wingman.onboarding.seen`) so returning users land straight on event
  select.
- `App.tsx` now waits for the onboarding-seen check before picking `Onboarding` or
  `EventSelect` as the initial route, so the splash gap is a blank frame rather than a flash of
  the wrong screen.

## What's not built yet

Known gaps vs. spec:
- Asset uploads (Phase 2) are retry-safe and idempotent but not true byte-range resumable —
  a dropped connection mid-upload restarts that file from scratch rather than resuming
  mid-stream.
- The enrichment trigger (Phase 3) and Event Review screen (Phase 4) haven't been exercised
  against a live Supabase project in this environment (sandboxed, no outbound network) —
  review the SQL/edge function/queries carefully before relying on them in production.
- Possible-duplicate detection (§12: "flag possible duplicate at review") has a
  `possible_duplicate_of` column reserved in the schema but nothing populates it yet.
