export type EventRole = 'visitor' | 'host';
export type SyncStatus = 'pending' | 'syncing' | 'synced' | 'failed';

export interface EventRow {
  id: string;
  name: string;
  role: EventRole;
  started_at: string;
  ended_at: string | null;
  created_at: string;
}

export interface ContactRow {
  id: string;
  event_id: string;
  capture_mode: EventRole;
  created_at: string;
  linkedin_url: string | null;
  card_photo_path: string | null;
  voice_memo_path: string | null;
  quick_text: string | null;
  quick_tags: string | null; // JSON-encoded string[]
  sync_status: SyncStatus;
  local_only: number; // 0 | 1
  server_id: string | null;
}

export interface SyncQueueRow {
  id: string;
  entity_type: string;
  entity_id: string;
  op: 'create' | 'update_asset' | 'update_fields';
  payload: string;
  attempts: number;
  last_error: string | null;
  next_retry_at: string | null;
  created_at: string;
}
