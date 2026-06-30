export interface SyncResult {
  ok: boolean;
  error?: string;
}

/**
 * Thin seam over the backend so the sync worker never talks to Supabase
 * directly. Swappable per §13 ("define one provider interface").
 */
export interface SyncProvider {
  isAvailable(): boolean;
  /** Upserts the event row. Idempotent on eventId. Must succeed before any of its contacts sync. */
  syncEvent(eventId: string): Promise<SyncResult>;
  /** Upserts the contact's raw fields, uploads any local assets, and marks it synced. Idempotent on contactId. */
  syncContact(contactId: string): Promise<SyncResult>;
}
