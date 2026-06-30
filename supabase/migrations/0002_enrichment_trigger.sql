-- Fires the enrich-contact edge function once a contact's assets have
-- landed (§9: "Triggered per contact once its assets are uploaded").
-- Uses pg_net for a fire-and-forget async HTTP call so the sync upsert
-- that set these columns is never slowed down by enrichment latency.

create extension if not exists pg_net;

-- Project URL and a service-role-scoped secret used only for this trigger.
-- Set once per project:
--   alter database postgres set app.settings.edge_function_base_url = 'https://<project-ref>.functions.supabase.co';
--   alter database postgres set app.settings.edge_function_secret = '<service-role-or-dedicated-secret>';

create or replace function trigger_enrich_contact()
returns trigger as $$
declare
  base_url text := current_setting('app.settings.edge_function_base_url', true);
  secret text := current_setting('app.settings.edge_function_secret', true);
  should_enrich boolean;
begin
  should_enrich := (
    new.enrichment_status = 'queued'
    and (new.card_photo_url is not null or new.voice_memo_url is not null or new.quick_text is not null)
    and (
      tg_op = 'INSERT'
      or old.card_photo_url is distinct from new.card_photo_url
      or old.voice_memo_url is distinct from new.voice_memo_url
    )
  );

  if should_enrich and base_url is not null then
    perform net.http_post(
      url := base_url || '/enrich-contact',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
      body := jsonb_build_object('contact_id', new.id)
    );
  end if;

  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists contacts_enrich on contacts;
create trigger contacts_enrich
  after insert or update on contacts
  for each row execute function trigger_enrich_contact();
