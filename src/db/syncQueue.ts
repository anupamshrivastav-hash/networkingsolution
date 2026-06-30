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

const MAX_ATTEMPTS = 8;

export async function listDueSyncJobs(now: string): Promise<SyncQueueRow[]> {
  const db = await getDb();
  return db.getAllAsync<SyncQueueRow>(
    `SELECT * FROM sync_queue
     WHERE attempts < ? AND (next_retry_at IS NULL OR next_retry_at <= ?)
     ORDER BY created_at ASC`,
    [MAX_ATTEMPTS, now]
  );
}

export async function deleteSyncJob(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, [id]);
}

/**
 * Records a failed attempt with exponential backoff + jitter (§8). Once
 * MAX_ATTEMPTS is exceeded the job is left in place (never dropped — no data
 * loss) but stops being picked up automatically; the contact's sync_status
 * is set to 'failed' so the UI can offer manual retry.
 */
export async function recordSyncFailure(job: SyncQueueRow, errorMessage: string): Promise<boolean> {
  const db = await getDb();
  const attempts = job.attempts + 1;
  const exceededMax = attempts >= MAX_ATTEMPTS;
  const backoffMs = Math.min(2 ** attempts * 1000, 5 * 60 * 1000);
  const jitterMs = Math.random() * backoffMs * 0.3;
  const nextRetryAt = new Date(Date.now() + backoffMs + jitterMs).toISOString();

  await db.runAsync(
    `UPDATE sync_queue SET attempts = ?, last_error = ?, next_retry_at = ? WHERE id = ?`,
    [attempts, errorMessage.slice(0, 500), exceededMax ? null : nextRetryAt, job.id]
  );
  return exceededMax;
}

/** Manual "retry sync" affordance: clears attempts so a stalled job is picked up again. */
export async function resetSyncJobsForEntity(entityId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE sync_queue SET attempts = 0, last_error = NULL, next_retry_at = NULL WHERE entity_id = ?`,
    [entityId]
  );
}

/** Manual "retry sync" affordance for every job that has exhausted its retries. */
export async function resetAllFailedSyncJobs(): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE sync_queue SET attempts = 0, last_error = NULL, next_retry_at = NULL`);
}
