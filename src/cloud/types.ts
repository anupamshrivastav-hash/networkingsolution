export type EnrichmentStatus = 'queued' | 'processing' | 'done' | 'failed' | 'needs_review';
export type ReviewStatus = 'open' | 'done' | 'snoozed';

export interface EnrichedContact {
  id: string;
  event_id: string;
  capture_mode: 'visitor' | 'host';
  linkedin_url: string | null;
  quick_text: string | null;
  quick_tags: string[] | null;

  name: string | null;
  company: string | null;
  title: string | null;
  email: string | null;
  phone: string | null;

  their_offering: string | null;
  help_area: string | null;
  my_objective: string | null;
  topics: string[] | null;
  what_stood_out: string | null;
  suggested_next_action: string | null;
  follow_up_priority: number | null;
  tags: string[] | null;
  transcript: string | null;
  draft_subject: string | null;
  draft_message: string | null;
  enrichment_status: EnrichmentStatus;
  approved: boolean;

  status: ReviewStatus;
  snoozed_until: string | null;
  possible_duplicate_of: string | null;

  created_at: string;
  updated_at: string;
}

export interface ContactReviewUpdate {
  approved?: boolean;
  status?: ReviewStatus;
  snoozed_until?: string | null;
  follow_up_priority?: number;
  draft_subject?: string;
  draft_message?: string;
}
