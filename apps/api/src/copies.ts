import { decodeMessage, foldTranscript, type TranscriptRow } from "@thc/gen-ui/protocol"
import { now, type Db } from "./db"
import { ownWords } from "./voice"

const MAX_THREADS = 20

export interface TextMatch {
  sessionId: string
  snippet: string
}

/** Quotes each word, so that FTS5 reads none of the user's input as query syntax. The last word may be unfinished. */
function matchQuery(input: string): string | null {
  // SQLite ends a string at a NUL, which would cut off the closing quote.
  const words = input.split(/[\s\0]+/).filter(Boolean).map(w => `"${w.replaceAll('"', '""')}"`)
  return words.length ? `${words.join(" ")}*` : null
}

/**
 * Everything that SQLite copies from transcripts: the canvas list, a full-text index of what the user and the agent wrote,
 * and what the user typed.
 * Tool output stays out: it is large and can hold secrets.
 */
export function createCopies(db: Db) {
  const clearCanvases = db.prepare("DELETE FROM canvases WHERE session_id = ?")
  const insertCanvas = db.prepare("INSERT INTO canvases (session_id, canvas_id, title, updated_at) VALUES (?, ?, ?, ?)")
  const lastIndexed = db.prepare("SELECT last_message_id FROM search_state WHERE session_id = ?")
  const setLast = db.prepare("INSERT OR REPLACE INTO search_state (session_id, last_message_id) VALUES (?, ?)")
  const clearText = db.prepare("DELETE FROM message_text WHERE session_id = ?")
  const insertText = db.prepare("INSERT INTO message_text (text, session_id, message_id) VALUES (?, ?, ?)")
  const clearSaid = db.prepare("DELETE FROM said WHERE session_id = ?")
  const insertSaid = db.prepare("INSERT INTO said (session_id, message_id, text, opens, said_at) VALUES (?, ?, ?, ?, ?)")
  const match = db.prepare(
    "SELECT session_id AS sessionId, snippet(message_text, 0, '', '', '…', 16) AS snippet FROM message_text WHERE message_text MATCH ? ORDER BY rank",
  )

  function writeCanvases(sessionId: string, messages: TranscriptRow[]) {
    const at = messages.at(-1)?.timestamp ?? now()
    clearCanvases.run(sessionId)
    for (const c of Object.values(foldTranscript(messages).canvases)) insertCanvas.run(sessionId, c.id, c.title, at)
  }

  function writeText(sessionId: string, messages: TranscriptRow[]) {
    const last = messages.at(-1)?.id ?? 0
    if (lastIndexed.get(sessionId)?.last_message_id === last) return
    clearText.run(sessionId)
    clearSaid.run(sessionId)
    const first = messages.find(m => m.role === "user")
    for (const m of messages) {
      if (m.role !== "user" && m.role !== "assistant") continue
      const text = decodeMessage(m.content ?? "").text.trim()
      if (text) insertText.run(text, sessionId, m.id)
      const typed = ownWords(m)
      if (typed) insertSaid.run(sessionId, m.id, typed, Number(m === first), m.timestamp)
    }
    setLast.run(sessionId, last)
  }

  function forgetText(sessionId: string) {
    clearText.run(sessionId)
    db.prepare("DELETE FROM search_state WHERE session_id = ?").run(sessionId)
  }

  return {
    hasText: (sessionId: string) => lastIndexed.get(sessionId) !== undefined,
    sessionIds: () =>
      (db.prepare("SELECT session_id AS id FROM search_state UNION SELECT session_id FROM canvases").all() as { id: string }[]).map(r => r.id),
    canvases: () =>
      db.prepare("SELECT session_id AS sessionId, canvas_id AS canvasId, title, updated_at AS updatedAt FROM canvases ORDER BY updated_at DESC LIMIT 6").all(),
    write(sessionId: string, messages: TranscriptRow[]) {
      db.exec("BEGIN")
      try {
        writeCanvases(sessionId, messages)
        writeText(sessionId, messages)
        db.exec("COMMIT")
      } catch (err) {
        db.exec("ROLLBACK")
        throw err
      }
    },
    /** The best match of each thread, best thread first. */
    find(input: string): TextMatch[] {
      const query = matchQuery(input)
      if (!query) return []
      const best = new Map<string, TextMatch>()
      for (const row of match.iterate(query) as Iterable<unknown> as Iterable<TextMatch>) {
        if (!best.has(row.sessionId)) best.set(row.sessionId, row)
        if (best.size === MAX_THREADS) break
      }
      return [...best.values()]
    },
    forgetText,
    forget(sessionId: string) {
      clearCanvases.run(sessionId)
      clearSaid.run(sessionId)
      forgetText(sessionId)
    },
  }
}
