import * as Crypto from 'expo-crypto';
import { getDb } from './db';
import { ContactRow, EventRole } from './types';
import { enqueueSyncJob } from './syncQueue';

export interface NewContactInput {
  eventId: string;
  captureMode: EventRole;
  linkedinUrl?: string | null;
  cardPhotoPath?: string | null;
  voiceMemoPath?: string | null;
  quickText?: string | null;
  quickTags?: string[] | null;
}

/**
 * Writes the single bundled contact record (§3 rule #3) and enqueues exactly
 * one sync job for it. All asset fields are optional; only event_id + created_at
 * are required, per §6.
 */
export async function createContact(input: NewContactInput): Promise<ContactRow> {
  const db = await getDb();
  const id = Crypto.randomUUID();
  const now = new Date().toISOString();
  const contact: ContactRow = {
    id,
    event_id: input.eventId,
    capture_mode: input.captureMode,
    created_at: now,
    linkedin_url: input.linkedinUrl ?? null,
    card_photo_path: input.cardPhotoPath ?? null,
    voice_memo_path: input.voiceMemoPath ?? null,
    quick_text: input.quickText ?? null,
    quick_tags: input.quickTags ? JSON.stringify(input.quickTags) : null,
    sync_status: 'pending',
    local_only: 1,
    server_id: null,
  };

  await db.runAsync(
    `INSERT INTO contacts (
      id, event_id, capture_mode, created_at, linkedin_url, card_photo_path,
      voice_memo_path, quick_text, quick_tags, sync_status, local_only, server_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      contact.id,
      contact.event_id,
      contact.capture_mode,
      contact.created_at,
      contact.linkedin_url,
      contact.card_photo_path,
      contact.voice_memo_path,
      contact.quick_text,
      contact.quick_tags,
      contact.sync_status,
      contact.local_only,
      contact.server_id,
    ]
  );

  await enqueueSyncJob({
    entityType: 'contact',
    entityId: contact.id,
    op: 'create',
    payload: contact,
  });

  return contact;
}

export async function listContactsForEvent(eventId: string): Promise<ContactRow[]> {
  const db = await getDb();
  return db.getAllAsync<ContactRow>(
    `SELECT * FROM contacts WHERE event_id = ? ORDER BY created_at DESC`,
    [eventId]
  );
}

export async function getContact(id: string): Promise<ContactRow | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<ContactRow>(`SELECT * FROM contacts WHERE id = ?`, [id]);
  return row ?? null;
}
