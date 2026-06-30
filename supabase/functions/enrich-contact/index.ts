// Supabase Edge Function (Deno). Triggered per contact once its assets are
// uploaded (§9). Never called from the mobile app directly — only the
// Postgres trigger in supabase/migrations/0002_enrichment_trigger.sql, or a
// manual re-run, invokes this.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { createAnthropicProvider } from '../_shared/llmProvider.ts';
import { createOpenAIWhisperProvider } from '../_shared/transcriptionProvider.ts';
import { ContactEnrichmentInput } from '../_shared/types.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY')!;
const TRANSCRIPTION_API_KEY = Deno.env.get('OPENAI_API_KEY')!;
// Must match app.settings.edge_function_secret set in 0002_enrichment_trigger.sql. This
// function should be deployed with --no-verify-jwt since the trigger sends this shared
// secret, not a Supabase user JWT.
const EDGE_FUNCTION_SECRET = Deno.env.get('EDGE_FUNCTION_SECRET')!;

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
const llm = createAnthropicProvider(ANTHROPIC_API_KEY);
const transcriber = createOpenAIWhisperProvider(TRANSCRIPTION_API_KEY);

interface EnrichRequest {
  contact_id: string;
}

function inferImageMediaType(path: string): string {
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

async function downloadAsBytes(bucket: string, path: string): Promise<Uint8Array> {
  const { data, error } = await supabase.storage.from(bucket).download(path);
  if (error || !data) throw new Error(`Failed to download ${bucket}/${path}: ${error?.message}`);
  return new Uint8Array(await data.arrayBuffer());
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

Deno.serve(async (req) => {
  const authHeader = req.headers.get('Authorization');
  if (authHeader !== `Bearer ${EDGE_FUNCTION_SECRET}`) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
  }

  let body: EnrichRequest;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'invalid JSON body' }), { status: 400 });
  }

  const contactId = body.contact_id;
  if (!contactId) {
    return new Response(JSON.stringify({ error: 'contact_id required' }), { status: 400 });
  }

  await supabase.from('contacts').update({ enrichment_status: 'processing' }).eq('id', contactId);

  try {
    const { data: contact, error: fetchError } = await supabase
      .from('contacts')
      .select(
        'id, event_id, capture_mode, card_photo_url, voice_memo_url, quick_text, quick_tags, events(name)'
      )
      .eq('id', contactId)
      .single();

    if (fetchError || !contact) throw new Error(`Contact not found: ${fetchError?.message}`);

    // Step 1: transcribe the voice memo, if any.
    let transcript: string | null = null;
    if (contact.voice_memo_url) {
      try {
        const bytes = await downloadAsBytes('voice-memos', contact.voice_memo_url);
        transcript = await transcriber.transcribe(bytes, 'audio/m4a');
      } catch (e) {
        console.error('Transcription step failed, continuing without it', e);
      }
    }

    // Step 2: extract structured fields from the card photo, if any.
    let card = null;
    if (contact.card_photo_url) {
      try {
        const bytes = await downloadAsBytes('card-photos', contact.card_photo_url);
        card = await llm.extractCard(bytesToBase64(bytes), inferImageMediaType(contact.card_photo_url));
      } catch (e) {
        console.error('Card extraction step failed, continuing without it', e);
      }
    }

    const enrichmentInput: ContactEnrichmentInput = {
      transcript,
      card,
      quickText: contact.quick_text,
      quickTags: contact.quick_tags,
      eventName: (contact as unknown as { events: { name: string } }).events?.name ?? 'Unknown event',
      role: contact.capture_mode,
    };

    // Step 3: structure the context. This is the field set most at risk of hallucination,
    // so a null result here means needs_review rather than guessed values.
    const context = await llm.structureContext(enrichmentInput);

    // Step 4: draft a follow-up, grounded only in the structured context.
    const draft = context ? await llm.draftFollowUp(enrichmentInput, context) : null;

    const updates: Record<string, unknown> = {
      transcript,
      name: card?.name ?? null,
      company: card?.company ?? null,
      title: card?.title ?? null,
      email: card?.email ?? null,
      phone: card?.phone ?? null,
      their_offering: context?.their_offering ?? null,
      help_area: context?.help_area ?? null,
      my_objective: context?.my_objective ?? null,
      topics: context?.topics ?? null,
      what_stood_out: context?.what_stood_out ?? null,
      suggested_next_action: context?.suggested_next_action ?? null,
      follow_up_priority: context?.follow_up_priority ?? null,
      tags: context?.tags ?? null,
      draft_subject: draft?.draft_subject ?? null,
      draft_message: draft?.draft_message ?? null,
      enrichment_status: context ? 'done' : 'needs_review',
    };

    await supabase.from('contacts').update(updates).eq('id', contactId);

    return new Response(JSON.stringify({ ok: true, enrichment_status: updates.enrichment_status }), {
      status: 200,
    });
  } catch (e) {
    console.error('Enrichment failed', e);
    await supabase
      .from('contacts')
      .update({ enrichment_status: 'failed' })
      .eq('id', contactId);
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500 });
  }
});
