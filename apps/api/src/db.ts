import { DatabaseSync } from "node:sqlite"

/**
 * Holds what the Hermes transcript does not: persona tags, run ids, inbox state and push subscriptions.
 * It also holds two copies made from transcripts: the canvas list and the text that search reads.
 * Both can be rebuilt from Hermes, and deleting a thread deletes them.
 */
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
      ended_at REAL,
      input_tokens INTEGER,
      output_tokens INTEGER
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
    -- One row per user or assistant message, without action lines or tool output.
    CREATE VIRTUAL TABLE IF NOT EXISTS message_text USING fts5(text, session_id UNINDEXED, message_id UNINDEXED);
    CREATE TABLE IF NOT EXISTS search_state (session_id TEXT PRIMARY KEY, last_message_id INTEGER NOT NULL);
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
  const threadColumns = db.prepare("PRAGMA table_info(threads)").all() as { name: string }[]
  // Which sessions to ask Hermes about when listing the archive, because its session list leaves them out.
  if (!threadColumns.some(c => c.name === "archived")) db.exec("ALTER TABLE threads ADD COLUMN archived INTEGER NOT NULL DEFAULT 0")
  const runColumns = db.prepare("PRAGMA table_info(runs)").all() as { name: string }[]
  for (const column of ["input_tokens", "output_tokens"]) {
    if (!runColumns.some(c => c.name === column)) db.exec(`ALTER TABLE runs ADD COLUMN ${column} INTEGER`)
  }
  return db
}

export const now = () => Date.now() / 1000
