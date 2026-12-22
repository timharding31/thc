import { decodeMessage, type TranscriptRow } from "@thc/gen-ui/protocol"
import type { Db } from "./db"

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

/** Full-text index of what the user and the agent wrote. Tool output stays out: it is large and can hold secrets. */
export function createSearch(db: Db) {
  const lastIndexed = db.prepare("SELECT last_message_id FROM search_state WHERE session_id = ?")
  const setLast = db.prepare("INSERT OR REPLACE INTO search_state (session_id, last_message_id) VALUES (?, ?)")
  const clear = db.prepare("DELETE FROM message_text WHERE session_id = ?")
  const insert = db.prepare("INSERT INTO message_text (text, session_id, message_id) VALUES (?, ?, ?)")
  const match = db.prepare(
    "SELECT session_id AS sessionId, snippet(message_text, 0, '', '', '…', 16) AS snippet FROM message_text WHERE message_text MATCH ? ORDER BY rank",
  )

  return {
    has: (sessionId: string) => lastIndexed.get(sessionId) !== undefined,
    index(sessionId: string, messages: TranscriptRow[]) {
      const last = messages.at(-1)?.id ?? 0
      if (lastIndexed.get(sessionId)?.last_message_id === last) return
      db.exec("BEGIN")
      try {
        clear.run(sessionId)
        for (const m of messages) {
          if (m.role !== "user" && m.role !== "assistant") continue
          const text = decodeMessage(m.content ?? "").text.trim()
          if (text) insert.run(text, sessionId, m.id)
        }
        setLast.run(sessionId, last)
        db.exec("COMMIT")
      } catch (err) {
        db.exec("ROLLBACK")
        throw err
      }
    },
    /** The best match of each thread, best thread first. */
    find(input: string): TextMatch[] {
      const query = matchQuery(input)
      const best = new Map<string, TextMatch>()
      if (!query) return []
      for (const row of match.iterate(query) as Iterable<unknown> as Iterable<TextMatch>) {
        if (!best.has(row.sessionId)) best.set(row.sessionId, row)
        if (best.size === MAX_THREADS) break
      }
      return [...best.values()]
    },
    forget(sessionId: string) {
      clear.run(sessionId)
      db.prepare("DELETE FROM search_state WHERE session_id = ?").run(sessionId)
    },
  }
}
