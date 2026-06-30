import * as Crypto from 'expo-crypto';
import { getDb } from './db';
import { EventRole, EventRow } from './types';
import { enqueueSyncJob } from './syncQueue';

export async function createEvent(name: string, role: EventRole): Promise<EventRow> {
  const db = await getDb();
  const id = Crypto.randomUUID();
  const now = new Date().toISOString();
  const event: EventRow = {
    id,
    name,
    role,
    started_at: now,
    ended_at: null,
    created_at: now,
  };
  await db.runAsync(
    `INSERT INTO events (id, name, role, started_at, ended_at, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [event.id, event.name, event.role, event.started_at, event.ended_at, event.created_at]
  );

  // Must sync before any of its contacts, since contacts.event_id is a foreign key
  // in the cloud schema — the sync worker processes jobs in creation order, so this
  // job is always queued first.
  await enqueueSyncJob({
    entityType: 'event',
    entityId: event.id,
    op: 'create',
    payload: event,
  });

  return event;
}

export async function listEvents(): Promise<EventRow[]> {
  const db = await getDb();
  return db.getAllAsync<EventRow>(`SELECT * FROM events ORDER BY created_at DESC`);
}

export async function getEvent(id: string): Promise<EventRow | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<EventRow>(`SELECT * FROM events WHERE id = ?`, [id]);
  return row ?? null;
}

export async function endEvent(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE events SET ended_at = ? WHERE id = ?`, [new Date().toISOString(), id]);
}

export async function countContactsForEvent(eventId: string): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM contacts WHERE event_id = ?`,
    [eventId]
  );
  return row?.count ?? 0;
}
