-- Phase 2 cloud schema (§6, §9). Mirrors the local SQLite tables and adds
-- the AI-derived enrichment columns the server-side pipeline (Phase 3) writes.

create extension if not exists "pgcrypto";

create table if not exists events (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  role text not null check (role in ('visitor', 'host')),
  started_at timestamptz not null,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists contacts (
  id uuid primary key, -- client-generated uuid; primary idempotency key for sync upserts
  owner_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  capture_mode text not null check (capture_mode in ('visitor', 'host')),
  device_created_at timestamptz not null,
  server_received_at timestamptz not null default now(),

  -- raw capture fields: device is source of truth, server never overwrites these (§8 conflict policy)
  linkedin_url text,
  card_photo_url text,
  voice_memo_url text,
  quick_text text,
  quick_tags jsonb,

  -- AI-derived enrichment (additive only, written by the Phase 3 pipeline)
  name text,
  company text,
  title text,
  email text,
  phone text,
  their_offering text,
  help_area text,
  my_objective text,
  topics jsonb,
  what_stood_out text,
  suggested_next_action text,
  follow_up_priority smallint check (follow_up_priority between 1 and 5),
  tags jsonb,
  transcript text,
  draft_subject text,
  draft_message text,
  enrichment_status text not null default 'queued'
    check (enrichment_status in ('queued', 'processing', 'done', 'failed', 'needs_review')),
  approved boolean not null default false,

  -- review/triage state (Phase 4)
  status text not null default 'open' check (status in ('open', 'done', 'snoozed')),
  snoozed_until timestamptz,
  possible_duplicate_of uuid references contacts(id),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_contacts_event on contacts(event_id);
create index if not exists idx_contacts_owner on contacts(owner_id);
create index if not exists idx_contacts_enrichment_status on contacts(enrichment_status);
create index if not exists idx_contacts_priority on contacts(follow_up_priority desc);

create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists contacts_set_updated_at on contacts;
create trigger contacts_set_updated_at
  before update on contacts
  for each row execute function set_updated_at();

alter table events enable row level security;
alter table contacts enable row level security;

create policy "events owner read" on events for select using (owner_id = auth.uid());
create policy "events owner write" on events for insert with check (owner_id = auth.uid());
create policy "events owner update" on events for update using (owner_id = auth.uid());

create policy "contacts owner read" on contacts for select using (owner_id = auth.uid());
create policy "contacts owner write" on contacts for insert with check (owner_id = auth.uid());
create policy "contacts owner update" on contacts for update using (owner_id = auth.uid());

-- Storage buckets for card photos and voice memos. Private; access only via signed URLs.
insert into storage.buckets (id, name, public)
values ('card-photos', 'card-photos', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('voice-memos', 'voice-memos', false)
on conflict (id) do nothing;

create policy "card photos owner rw" on storage.objects for all
  using (bucket_id = 'card-photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'card-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "voice memos owner rw" on storage.objects for all
  using (bucket_id = 'voice-memos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'voice-memos' and (storage.foldername(name))[1] = auth.uid()::text);
