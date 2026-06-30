import * as SQLite from 'expo-sqlite';

const DB_NAME = 'wingman.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

const SCHEMA_STATEMENTS = `
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('visitor', 'host')),
  started_at TEXT NOT NULL,
  ended_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  capture_mode TEXT NOT NULL CHECK (capture_mode IN ('visitor', 'host')),
  created_at TEXT NOT NULL,
  linkedin_url TEXT,
  card_photo_path TEXT,
  voice_memo_path TEXT,
  quick_text TEXT,
  quick_tags TEXT,
  sync_status TEXT NOT NULL DEFAULT 'pending' CHECK (sync_status IN ('pending', 'syncing', 'synced', 'failed')),
  local_only INTEGER NOT NULL DEFAULT 1,
  server_id TEXT
);

CREATE TABLE IF NOT EXISTS sync_queue (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  op TEXT NOT NULL CHECK (op IN ('create', 'update_asset', 'update_fields')),
  payload TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  next_retry_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_contacts_event ON contacts(event_id);
CREATE INDEX IF NOT EXISTS idx_contacts_sync_status ON contacts(sync_status);
CREATE INDEX IF NOT EXISTS idx_sync_queue_entity ON sync_queue(entity_id);
`;

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(SCHEMA_STATEMENTS);
      return db;
    })();
  }
  return dbPromise;
}
