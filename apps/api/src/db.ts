import { DatabaseSync } from "node:sqlite"

/** Holds only what the Hermes transcript does not: persona tags, run ids, inbox state and push subscriptions. */
export type Db = DatabaseSync

export function openDb(path: string): Db {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS threads (
      session_id TEXT PRIMARY KEY,
      persona_id TEXT NOT NULL,
      provider TEXT,
      model TEXT,
      seen_at REAL NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS runs (
      run_id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      input TEXT NOT NULL,
      started_at REAL NOT NULL,
      ended_at REAL
    );
    CREATE INDEX IF NOT EXISTS runs_by_session ON runs (session_id, started_at DESC);
    CREATE TABLE IF NOT EXISTS inbox (
      id TEXT PRIMARY KEY,
      bucket TEXT NOT NULL,
      kind TEXT NOT NULL,
      session_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      prompt TEXT,
      created_at REAL NOT NULL,
      resolved_at REAL
    );
    CREATE INDEX IF NOT EXISTS inbox_open ON inbox (resolved_at, created_at DESC);
    -- An index of what the transcripts hold, so Home can list canvases without reading every thread.
    CREATE TABLE IF NOT EXISTS canvases (
      session_id TEXT NOT NULL,
      canvas_id TEXT NOT NULL,
      title TEXT NOT NULL,
      updated_at REAL NOT NULL,
      PRIMARY KEY (session_id, canvas_id)
    );
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      subscription TEXT NOT NULL,
      created_at REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS deliveries (id TEXT PRIMARY KEY, received_at REAL NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `)
  const columns = db.prepare("PRAGMA table_info(inbox)").all() as { name: string }[]
  if (!columns.some(c => c.name === "idea")) db.exec("ALTER TABLE inbox ADD COLUMN idea TEXT")
  return db
}

export const now = () => Date.now() / 1000
