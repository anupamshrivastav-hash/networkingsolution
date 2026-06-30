import NetInfo from '@react-native-community/netinfo';
import { markContactSyncStatus } from '../db/contacts';
import { deleteSyncJob, listDueSyncJobs, recordSyncFailure } from '../db/syncQueue';
import { SyncQueueRow } from '../db/types';
import { supabaseSyncProvider } from './supabaseSyncProvider';
import { SyncProvider } from './types';

const DRAIN_INTERVAL_MS = 20_000;

let draining = false;
let intervalHandle: ReturnType<typeof setInterval> | null = null;
let netInfoUnsubscribe: (() => void) | null = null;
let provider: SyncProvider = supabaseSyncProvider;

async function processJob(job: SyncQueueRow): Promise<void> {
  if (job.entity_type === 'event') {
    const result = await provider.syncEvent(job.entity_id);
    if (result.ok) {
      await deleteSyncJob(job.id);
    } else {
      await recordSyncFailure(job, result.error ?? 'unknown error');
    }
    return;
  }

  if (job.entity_type !== 'contact') {
    // Unknown job types are left in the queue rather than silently dropped.
    return;
  }

  await markContactSyncStatus(job.entity_id, 'syncing');
  const result = await provider.syncContact(job.entity_id);

  if (result.ok) {
    await deleteSyncJob(job.id);
    await markContactSyncStatus(job.entity_id, 'synced', job.entity_id);
  } else {
    const gaveUp = await recordSyncFailure(job, result.error ?? 'unknown error');
    await markContactSyncStatus(job.entity_id, gaveUp ? 'failed' : 'pending');
  }
}

/** Drains every currently-due job once. Safe to call repeatedly/concurrently — re-entrancy guarded. */
export async function drainSyncQueue(): Promise<void> {
  if (draining) return;
  if (!provider.isAvailable()) return;

  const net = await NetInfo.fetch();
  if (net.isConnected === false) return;

  draining = true;
  try {
    const jobs = await listDueSyncJobs(new Date().toISOString());
    for (const job of jobs) {
      await processJob(job);
    }
  } finally {
    draining = false;
  }
}

/** Starts the background worker: periodic drain + drain-on-reconnect. Call once at app startup. */
export function startSyncWorker(): () => void {
  if (intervalHandle) return stopSyncWorker;

  intervalHandle = setInterval(() => {
    drainSyncQueue().catch((e) => console.warn('sync drain failed', e));
  }, DRAIN_INTERVAL_MS);

  netInfoUnsubscribe = NetInfo.addEventListener((state) => {
    if (state.isConnected) {
      drainSyncQueue().catch((e) => console.warn('sync drain failed', e));
    }
  });

  drainSyncQueue().catch((e) => console.warn('sync drain failed', e));

  return stopSyncWorker;
}

export function stopSyncWorker(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
  if (netInfoUnsubscribe) {
    netInfoUnsubscribe();
    netInfoUnsubscribe = null;
  }
}

/** Test/dev seam: swap the provider (e.g. for a mock backend in tests). */
export function setSyncProvider(p: SyncProvider): void {
  provider = p;
}
