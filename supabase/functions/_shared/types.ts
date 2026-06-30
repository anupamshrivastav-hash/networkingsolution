// Deno edge function shared types (§9). Kept dependency-free so they can be
// imported by any function without npm specifiers.

export interface CardExtraction {
  name: string | null;
  company: string | null;
  title: string | null;
  email: string | null;
  phone: string | null;
}

export interface ContextStructure {
  their_offering: string | null;
  help_area: string | null;
  my_objective: string | null;
  topics: string[];
  what_stood_out: string | null;
  suggested_next_action: string | null;
  follow_up_priority: 1 | 2 | 3 | 4 | 5;
  tags: string[];
}

export interface DraftMessage {
  draft_subject: string;
  draft_message: string;
}

export interface ContactEnrichmentInput {
  transcript: string | null;
  card: CardExtraction | null;
  quickText: string | null;
  quickTags: string[] | null;
  eventName: string;
  role: 'visitor' | 'host';
}

export function isCardExtraction(v: unknown): v is CardExtraction {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  const fields = ['name', 'company', 'title', 'email', 'phone'];
  return fields.every((f) => o[f] === null || typeof o[f] === 'string');
}

export function isContextStructure(v: unknown): v is ContextStructure {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  const nullableStringFields = ['their_offering', 'help_area', 'my_objective', 'what_stood_out', 'suggested_next_action'];
  if (!nullableStringFields.every((f) => o[f] === null || typeof o[f] === 'string')) return false;
  if (!Array.isArray(o.topics) || !o.topics.every((t) => typeof t === 'string')) return false;
  if (!Array.isArray(o.tags) || !o.tags.every((t) => typeof t === 'string')) return false;
  if (typeof o.follow_up_priority !== 'number' || o.follow_up_priority < 1 || o.follow_up_priority > 5) return false;
  return true;
}

export function isDraftMessage(v: unknown): v is DraftMessage {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o.draft_subject === 'string' && typeof o.draft_message === 'string';
}
