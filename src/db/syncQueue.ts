import * as Crypto from 'expo-crypto';
import { getDb } from './db';
import { SyncQueueRow } from './types';

interface EnqueueInput {
  entityType: string;
  entityId: string;
  op: SyncQueueRow['op'];
  payload: unknown;
}

/**
 * Phase 1 only enqueues jobs locally — it never touches the network.
 * The background worker that drains this queue is built in Phase 2 (§8).
 */
export async function enqueueSyncJob(input: EnqueueInput): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO sync_queue (id, entity_type, entity_id, op, payload, attempts, last_error, next_retry_at, created_at)
     VALUES (?, ?, ?, ?, ?, 0, NULL, NULL, ?)`,
    [
      Crypto.randomUUID(),
      input.entityType,
      input.entityId,
      input.op,
      JSON.stringify(input.payload),
      new Date().toISOString(),
    ]
  );
}

export async function listPendingSyncJobs(): Promise<SyncQueueRow[]> {
  const db = await getDb();
  return db.getAllAsync<SyncQueueRow>(`SELECT * FROM sync_queue ORDER BY created_at ASC`);
}
