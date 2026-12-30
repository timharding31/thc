import { DatabaseSync } from "node:sqlite"

/**
 * Holds what the Hermes transcript does not: agents, persona tags, run ids, inbox state and push subscriptions.
 * It also holds copies made from transcripts: the canvas list, the text that search reads, and what the user typed.
 * All can be rebuilt from Hermes, and deleting a thread deletes them.
 */
export type Db = DatabaseSync

export function openDb(path: string): Db {
  const db = new DatabaseSync(path)
  const hadSaid = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'said'").get()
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
    -- One row per user or assistant message, without action lines or tool output.
    CREATE VIRTUAL TABLE IF NOT EXISTS message_text USING fts5(text, session_id UNINDEXED, message_id UNINDEXED);
    CREATE TABLE IF NOT EXISTS search_state (session_id TEXT PRIMARY KEY, last_message_id INTEGER NOT NULL);
    -- What the user typed, without what Hermes or the app wrote for them. \`opens\` marks the first message of a thread.
    CREATE TABLE IF NOT EXISTS said (
      session_id TEXT NOT NULL,
      message_id INTEGER NOT NULL,
      text TEXT NOT NULL,
      opens INTEGER NOT NULL,
      said_at REAL NOT NULL,
      PRIMARY KEY (session_id, message_id)
    );
    -- First messages learned from \`said\`. \`source\` is a hash of what they were learned from.
    CREATE TABLE IF NOT EXISTS openings (persona_id TEXT PRIMARY KEY, source TEXT NOT NULL, starters TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      subscription TEXT NOT NULL,
      created_at REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS deliveries (id TEXT PRIMARY KEY, received_at REAL NOT NULL);
    CREATE TABLE IF NOT EXISTS personas (id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `)
  // The next backfill then reads every thread again and fills `said`.
  if (!hadSaid) db.exec("DELETE FROM search_state")
  addColumn(db, "inbox", "idea", "TEXT")
  // Hermes leaves archived sessions out of its session list, so this column records which ones to ask it about.
  addColumn(db, "threads", "archived", "INTEGER NOT NULL DEFAULT 0")
  addColumn(db, "runs", "input_tokens", "INTEGER")
  addColumn(db, "runs", "output_tokens", "INTEGER")
  return db
}

/** For a column that databases made by an older version lack. */
function addColumn(db: Db, table: string, column: string, type: string) {
  if (!db.prepare("SELECT 1 FROM pragma_table_info(?) WHERE name = ?").get(table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
}

export const now = () => Date.now() / 1000
