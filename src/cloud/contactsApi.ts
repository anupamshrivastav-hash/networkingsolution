import { getSupabase } from '../config/supabaseClient';
import { ContactReviewUpdate, EnrichedContact } from './types';

const REVIEW_COLUMNS = `
  id, event_id, capture_mode, linkedin_url, quick_text, quick_tags,
  name, company, title, email, phone,
  their_offering, help_area, my_objective, topics, what_stood_out,
  suggested_next_action, follow_up_priority, tags, transcript,
  draft_subject, draft_message, enrichment_status, approved,
  status, snoozed_until, possible_duplicate_of, created_at, updated_at
`;

/**
 * Reads enriched contacts straight from the cloud — enrichment (Phase 3) is
 * server-side only and is never mirrored back into local SQLite. Returns an
 * empty list (not an error) when Supabase isn't configured or unreachable,
 * since the review screen is a "once back online" feature, not a capture path.
 */
export async function fetchEnrichedContacts(eventId: string): Promise<EnrichedContact[]> {
  const supabase = getSupabase();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('contacts')
    .select(REVIEW_COLUMNS)
    .eq('event_id', eventId)
    .order('follow_up_priority', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('fetchEnrichedContacts failed', error.message);
    return [];
  }
  return (data ?? []) as unknown as EnrichedContact[];
}

export async function updateContactReview(
  contactId: string,
  updates: ContactReviewUpdate
): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;

  const { error } = await supabase.from('contacts').update(updates).eq('id', contactId);
  if (error) {
    console.warn('updateContactReview failed', error.message);
    return false;
  }
  return true;
}
