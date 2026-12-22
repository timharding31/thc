import type { TranscriptRow } from "@thc/gen-ui/protocol"
import { decodeMessage, foldTranscript } from "@thc/gen-ui/protocol"
import type { Persona } from "./config"
import { now, type Db } from "./db"
import type { EventBus } from "./events"
import { HermesError, TERMINAL, type Hermes, type HermesSession, type Prompt } from "./hermes"
import { buildInstructions } from "./instructions"
import { createSearch } from "./search"

export interface ThreadSummary {
  id: string
  title: string
  preview: string
  personaId: string
  model: string | null
  source: "app" | "signal"
  updatedAt: number
  running: boolean
  unread: boolean
  pinned: boolean
  archived: boolean
  parentId: string | null
}

export interface SearchHit {
  id: string
  title: string
  personaId: string
  /** Raw transcript text. Never render it as HTML. */
  snippet: string
}

export interface ActiveRun {
  runId: string
  input: string
  startedAt: number
  status: string
  prompts: Prompt[]
}

/** A run that has ended. The counts are null when Hermes reported none. */
export interface FinishedRun {
  input: string
  startedAt: number
  inputTokens: number | null
  outputTokens: number | null
}

export interface ThreadDetail {
  thread: ThreadSummary
  messages: TranscriptRow[]
  activeRun: ActiveRun | null
  runs: FinishedRun[]
}

interface ThreadRow {
  session_id: string
  persona_id: string
  provider: string | null
  model: string | null
  seen_at: number
}

interface RunRow {
  run_id: string
  session_id: string
  input: string
  started_at: number
  ended_at: number | null
}

/** Hermes can create the session that continues a compacted one shortly before it ends the old one. */
const COMPACTION_SECONDS = 60

/** True when `session` goes on from the compacted `parent`. A fork made before the compaction is a thread of its own. */
const continues = (session: HermesSession, parent: HermesSession) =>
  parent.end_reason === "compression" && session.started_at >= (parent.ended_at ?? 0) - COMPACTION_SECONDS

const isGone = (err: unknown) => err instanceof HermesError && err.status === 404

export type Threads = ReturnType<typeof createThreads>

export function createThreads(db: Db, hermes: Hermes, personas: Persona[], mediaRoots: string[], bus: EventBus) {
  const search = createSearch(db)
  const removed = new Set<string>()
  const getThread = db.prepare("SELECT * FROM threads WHERE session_id = ?")
  const openRuns = db.prepare("SELECT * FROM runs WHERE session_id = ? AND ended_at IS NULL ORDER BY started_at DESC")
  const endRun = db.prepare("UPDATE runs SET ended_at = ?, input_tokens = ?, output_tokens = ? WHERE run_id = ? AND ended_at IS NULL")
  const finishedRuns = db.prepare(
    "SELECT input, started_at AS startedAt, input_tokens AS inputTokens, output_tokens AS outputTokens FROM runs WHERE session_id = ? AND ended_at IS NOT NULL ORDER BY started_at",
  )
  const upsert = db.prepare(
    "INSERT INTO threads (session_id, persona_id, provider, model, seen_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (session_id) DO NOTHING",
  )

  const setArchived = db.prepare("UPDATE threads SET archived = ? WHERE session_id = ?")

  const rowFor = (id: string) => getThread.get(id) as ThreadRow | undefined
  const personaById = (id: string | undefined) => personas.find(p => p.id === id) ?? personas[0]

  /** Hermes gives a compacted conversation a new id. The new row takes over its parent's settings. */
  function ensureRow(session: HermesSession): ThreadRow | undefined {
    const own = rowFor(session.id)
    if (own || !session.parent_session_id) return own
    const parent = rowFor(session.parent_session_id)
    if (!parent) return undefined
    upsert.run(session.id, parent.persona_id, parent.provider, parent.model, parent.seen_at)
    return rowFor(session.id)
  }

  function summarize(session: HermesSession): ThreadSummary {
    const row = ensureRow(session)
    const updatedAt = session.last_active ?? session.started_at
    const running = (openRuns.all(session.id) as unknown as RunRow[]).length > 0
    const preview = decodeMessage(session.preview ?? "").text.trim()
    return {
      id: session.id,
      title: session.title || preview.slice(0, 60) || "New thread",
      preview,
      personaId: personaById(row?.persona_id).id,
      model: row?.model ?? session.model,
      source: session.source === "signal" ? "signal" : "app",
      updatedAt,
      running,
      unread: Boolean(row && !running && updatedAt > row.seen_at + 1),
      pinned: session.pinned,
      archived: session.archived,
      parentId: session.parent_session_id,
    }
  }

  async function start(sessionId: string, text: string, key: string, canvasId?: string): Promise<string> {
    const instructions = buildInstructions(personaById(rowFor(sessionId)?.persona_id), mediaRoots, canvasId)
    const run = await hermes.startRun({ input: text, session_id: sessionId, instructions }, key)
    // The thread may have been deleted while Hermes started the run.
    if (!removed.has(sessionId))
      db.prepare("INSERT OR IGNORE INTO runs (run_id, session_id, input, started_at) VALUES (?, ?, ?, ?)").run(run.run_id, sessionId, text, now())
    return run.run_id
  }

  function indexCanvases(sessionId: string, messages: TranscriptRow[]) {
    const { canvases } = foldTranscript(messages)
    const at = messages.at(-1)?.timestamp ?? now()
    db.prepare("DELETE FROM canvases WHERE session_id = ?").run(sessionId)
    const insert = db.prepare("INSERT INTO canvases (session_id, canvas_id, title, updated_at) VALUES (?, ?, ?, ?)")
    for (const c of Object.values(canvases)) insert.run(sessionId, c.id, c.title, at)
  }

  function indexThread(sessionId: string, messages: TranscriptRow[]) {
    // The thread may have been deleted while its messages were on the way.
    if (removed.has(sessionId)) return
    try {
      indexCanvases(sessionId, messages)
      search.index(sessionId, messages)
    } catch (err) {
      // They are only copies. A full disk must not stop a thread from opening or a push from going out.
      console.error(`Could not index thread ${sessionId}`, err)
    }
  }

  /** Deletes what `indexThread` wrote. */
  function forget(sessionId: string) {
    db.prepare("DELETE FROM canvases WHERE session_id = ?").run(sessionId)
    search.forget(sessionId)
  }

  /** Null when Hermes no longer has the session. Its copies are then deleted. */
  async function findSession(id: string): Promise<HermesSession | null> {
    try {
      return await hermes.session(id)
    } catch (err) {
      if (!isGone(err)) throw err
      forget(id)
      return null
    }
  }

  async function activeRun(sessionId: string): Promise<ActiveRun | null> {
    let active: ActiveRun | null = null
    for (const row of openRuns.all(sessionId) as unknown as RunRow[]) {
      try {
        const run = await hermes.run(row.run_id)
        if (TERMINAL.has(run.status)) {
          // A run that failed early may report zeros, which means nothing was counted.
          const usage = run.usage?.input_tokens || run.usage?.output_tokens ? run.usage : undefined
          const first = endRun.run(now(), usage?.input_tokens ?? null, usage?.output_tokens ?? null, row.run_id).changes > 0
          // A steer that came too late becomes the next message. After Stop it is dropped.
          if (first && run.status === "completed" && run.pending_steer) {
            const next = await start(sessionId, run.pending_steer, `steer-${row.run_id}`)
            active = { runId: next, input: run.pending_steer, startedAt: now(), status: "running", prompts: [] }
          }
        }
        // Hermes runs a session's turns in order, so the oldest open run is the live one.
        else active = { runId: row.run_id, input: row.input, startedAt: row.started_at, status: run.status, prompts: run.pending_controls ?? [] }
      } catch (err) {
        if (isGone(err)) endRun.run(now(), null, null, row.run_id)
        else throw err
      }
    }
    return active
  }

  const changed = (sessionId: string) => {
    bus.emit({ type: "threads" })
    bus.emit({ type: "thread", sessionId })
  }

  async function list(): Promise<ThreadSummary[]> {
    const [app, signal] = await Promise.all([hermes.sessions("api_server", 100), hermes.sessions("signal", 20)])
    return [...app, ...signal]
      .filter(s => !s.hidden && !s.is_internal_child && !s.archived && (s.message_count > 0 || rowFor(s.id)))
      .map(summarize)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
  }

  /** Hermes decides what is archived. A record that it no longer agrees with is cleared. */
  async function archived(): Promise<ThreadSummary[]> {
    const rows = db.prepare("SELECT session_id FROM threads WHERE archived = 1").all() as { session_id: string }[]
    const threads = await Promise.all(
      rows.map(async ({ session_id: id }) => {
        const session = await findSession(id)
        if (session?.archived) return summarize(session)
        setArchived.run(0, id)
        return null
      }),
    )
    return threads.filter(t => t !== null).sort((a, b) => b.updatedAt - a.updatedAt)
  }

  /**
   * Indexes the listed threads that have no search entry, and drops the copies of sessions deleted in Hermes.
   * One request at a time. Never rejects: the next start tries again.
   */
  async function backfill() {
    let threads: ThreadSummary[]
    try {
      threads = await list()
    } catch (err) {
      console.error("Search backfill could not list the threads", err)
      return
    }
    for (const { id } of threads) {
      if (search.has(id)) continue
      try {
        const messages = await hermes.messages(id)
        // Opening the thread meanwhile indexed newer messages than these.
        if (!search.has(id)) indexThread(id, messages)
      } catch (err) {
        console.error(`Search backfill skipped thread ${id}`, err)
      }
    }
    const listed = new Set(threads.map(t => t.id))
    const copied = db.prepare("SELECT session_id AS id FROM search_state UNION SELECT session_id FROM canvases").all() as { id: string }[]
    for (const { id } of copied) {
      if (listed.has(id)) continue
      try {
        await findSession(id)
      } catch (err) {
        console.error(`Search backfill could not check thread ${id}`, err)
      }
    }
  }

  async function searchThreads(query: string): Promise<SearchHit[]> {
    let dropped = false
    const hits = await Promise.all(
      search.find(query).map(async ({ sessionId, snippet }) => {
        const session = await findSession(sessionId)
        // A compacted thread goes on under a new id, which has its own rows.
        if (!session || session.hidden || session.is_internal_child || session.end_reason === "compression") {
          search.forget(sessionId)
          dropped = true
          return null
        }
        const { id, title, personaId } = summarize(session)
        return { id, title, personaId, snippet }
      }),
    )
    // The dropped sessions took places that weaker matches can now have.
    return dropped ? searchThreads(query) : hits.filter(h => h !== null)
  }

  return {
    summarize,
    /** True when the user deleted the thread in THC, so nothing may store its text again. */
    isRemoved: (id: string) => removed.has(id),
    activeRun,
    indexThread,
    canvases: () =>
      db.prepare("SELECT session_id AS sessionId, canvas_id AS canvasId, title, updated_at AS updatedAt FROM canvases ORDER BY updated_at DESC LIMIT 6").all(),
    list,
    archived,
    backfill,
    search: searchThreads,
    async get(id: string): Promise<ThreadDetail> {
      // Read the run first: if it ends in between, the messages already include its result.
      const run = await activeRun(id)
      const [session, messages] = await Promise.all([hermes.session(id), hermes.messages(id)]).catch((err: unknown) => {
        if (isGone(err)) forget(id)
        throw err
      })
      indexThread(id, messages)
      return {
        thread: summarize({ ...session, last_active: messages.at(-1)?.timestamp ?? session.started_at }),
        messages: messages.filter(m => m.role !== "session_meta" && m.role !== "system"),
        activeRun: run,
        runs: finishedRuns.all(id) as unknown as FinishedRun[],
      }
    },
    async create(personaId: string, model?: { provider: string; model: string }): Promise<ThreadSummary> {
      const persona = personas.find(p => p.id === personaId)
      if (!persona) throw new HermesError(400, "Unknown persona")
      const session = await hermes.createSession({})
      const pick = model ?? persona.model
      if (pick) await hermes.setModel(session.id, pick.provider, pick.model)
      upsert.run(session.id, persona.id, pick?.provider ?? null, pick?.model ?? null, now())
      bus.emit({ type: "threads" })
      return summarize(session)
    },
    async fork(id: string): Promise<ThreadSummary> {
      const row = rowFor(id)
      const session = await hermes.forkSession(id)
      upsert.run(session.id, personaById(row?.persona_id).id, row?.provider ?? null, row?.model ?? null, now())
      if (row?.provider && row.model) await hermes.setModel(session.id, row.provider, row.model)
      bus.emit({ type: "threads" })
      return summarize(session)
    },
    async update(id: string, patch: { title?: string; pinned?: boolean; archived?: boolean }) {
      const session = await hermes.patchSession(id, patch)
      if (patch.archived !== undefined) {
        // A thread that THC never wrote to, such as a Signal one, needs a row to hold the record.
        if (patch.archived && !ensureRow(session)) upsert.run(id, personas[0].id, null, null, now())
        setArchived.run(Number(patch.archived), id)
      }
      changed(id)
    },
    async remove(id: string) {
      const copies = [id]
      // A compacted conversation leaves its older text under the sessions that it continues.
      let session = await findSession(id)
      while (session?.parent_session_id) {
        const parent = await findSession(session.parent_session_id)
        if (!parent || !continues(session, parent)) break
        copies.push(parent.id)
        session = parent
      }
      await hermes.deleteSession(id).catch((err: unknown) => {
        if (!isGone(err)) throw err
      })
      for (const copy of copies) {
        removed.add(copy)
        forget(copy)
        // An idea outlives its thread, or Hermes could raise it again.
        db.prepare("UPDATE inbox SET session_id = '' WHERE session_id = ? AND kind = 'idea'").run(copy)
        for (const table of ["threads", "runs", "inbox"]) db.prepare(`DELETE FROM ${table} WHERE session_id = ?`).run(copy)
      }
      bus.emit({ type: "threads" })
      bus.emit({ type: "inbox" })
    },
    async setModel(id: string, provider: string, model: string) {
      await hermes.setModel(id, provider, model)
      upsert.run(id, personas[0].id, provider, model, now())
      db.prepare("UPDATE threads SET provider = ?, model = ? WHERE session_id = ?").run(provider, model, id)
      changed(id)
    },
    async send(id: string, text: string, clientId: string, canvasId?: string): Promise<{ runId: string }> {
      const session = await hermes.session(id)
      if (session.source !== "api_server") throw new HermesError(409, "This thread belongs to Signal. Reply there.")
      if (!ensureRow(session)) upsert.run(id, personas[0].id, null, null, now())
      const runId = await start(id, text, clientId, canvasId)
      changed(id)
      return { runId }
    },
    seen(id: string) {
      db.prepare("UPDATE threads SET seen_at = ? WHERE session_id = ?").run(now(), id)
      const { changes } = db
        .prepare("UPDATE inbox SET resolved_at = ? WHERE session_id = ? AND bucket = 'worth_seeing' AND resolved_at IS NULL")
        .run(now(), id)
      bus.emit({ type: "threads" })
      if (changes) bus.emit({ type: "inbox" })
    },
    runSession: (runId: string) =>
      (db.prepare("SELECT session_id FROM runs WHERE run_id = ?").get(runId) as { session_id: string } | undefined)?.session_id,
    latestRun: (sessionId: string) =>
      db.prepare("SELECT * FROM runs WHERE session_id = ? ORDER BY started_at DESC LIMIT 1").get(sessionId) as unknown as RunRow | undefined,
    changed,
  }
}
