import { createHash } from "node:crypto"
import { decodeMessage, type TranscriptRow } from "@thc/gen-ui/protocol"
import { OPEN_PROMPT, type Completer } from "./complete"
import type { Persona } from "./config"
import type { Db } from "./db"
import type { EventBus } from "./events"

const SAMPLES = 40
const SAMPLE_CHARS = 200
/** Threads are indexed in bursts, so wait for the last one before asking the model. */
const REFRESH_MS = 2000

/**
 * What the user typed in a transcript row, or "" when someone else wrote it. Hermes saves cron deliveries and
 * other notes as user messages, a card tap sends a summary that the app wrote, and a discussed idea or piece of feedback quotes other people.
 */
export function ownWords(row: TranscriptRow): string {
  if (row.role !== "user") return ""
  const { actions, text } = decodeMessage(row.content ?? "")
  if (actions.some(a => "action" in a)) return ""
  const typed = text.split("\n").filter(line => !/^(MEDIA:|@image:)/.test(line)).join("\n").trim()
  return /^\[|^Let's discuss this (idea for .*public posts|feedback on THC\. Another person)/.test(typed) ? "" : typed
}

interface Said {
  text: string
  opens: number
  personaId: string | null
}

export type Voice = ReturnType<typeof createVoice>

/** Learns from what the user typed: how they write, and what they open each agent with. */
export function createVoice(db: Db, personas: Persona[], completer: Completer, bus: EventBus) {
  const recent = db.prepare(
    "SELECT text, opens, persona_id AS personaId FROM said LEFT JOIN threads USING (session_id) ORDER BY said_at DESC, message_id DESC LIMIT 1000",
  )
  const learned = db.prepare("SELECT source, starters FROM openings WHERE persona_id = ?")
  const save = db.prepare("INSERT OR REPLACE INTO openings (persona_id, source, starters) VALUES (?, ?, ?)")

  /** Threads without a known agent belong to the first one. */
  const agentOf = (row: Said) => (personas.find(p => p.id === row.personaId) ?? personas[0]).id
  const rows = () => recent.all() as unknown as Said[]
  const clip = (text: string) => text.replace(/\s+/g, " ").slice(0, SAMPLE_CHARS)

  async function refresh() {
    if (!completer.enabled) return
    const openers = rows().filter(r => r.opens)
    let changed = false
    // A copy, because the user can delete an agent while the model answers.
    for (const persona of personas.slice()) {
      const counts = new Map<string, number>()
      for (const row of openers) if (agentOf(row) === persona.id) counts.set(clip(row.text), (counts.get(clip(row.text)) ?? 0) + 1)
      if (!counts.size) {
        changed = db.prepare("DELETE FROM openings WHERE persona_id = ?").run(persona.id).changes > 0 || changed
        continue
      }
      const input = { name: persona.name, role: persona.role, starters: persona.starters, openers: [...counts].slice(0, SAMPLES).map(([text, times]) => ({ text, times })) }
      // A hash, so that no copy of the user's messages outlives a deleted thread. A new prompt learns again.
      const source = createHash("sha256").update(OPEN_PROMPT + JSON.stringify(input)).digest("hex")
      if (learned.get(persona.id)?.source === source) continue
      const starters = await completer.open(input)
      if (!starters.length || !personas.some(p => p.id === persona.id)) continue
      save.run(persona.id, source, JSON.stringify(starters))
      changed = true
    }
    if (changed) bus.emit({ type: "bootstrap" })
  }

  let timer: NodeJS.Timeout | undefined
  let queue = Promise.resolve()
  /** One at a time, so an older answer never replaces a newer one. */
  const refreshNow = () => (queue = queue.then(refresh).catch(err => console.error("Could not learn openings", err)))

  return {
    refreshNow,
    refreshSoon() {
      clearTimeout(timer)
      timer = setTimeout(refreshNow, REFRESH_MS).unref()
    },
    /** First messages to offer for an agent. The ones from its settings stand in until there is something to learn from. */
    starters(persona: Persona): string[] {
      const row = learned.get(persona.id) as { starters: string } | undefined
      return completer.enabled && row ? (JSON.parse(row.starters) as string[]) : persona.starters
    },
    /** Things the user typed to this agent, newest first. Those that begin like `draft` come first. */
    samples(personaId?: string, draft = ""): string[] {
      const start = clip(draft.trim()).toLowerCase()
      const rank = (r: Said) => (start && r.text.toLowerCase().startsWith(start) ? 0 : 1)
      return [...new Set(rows().filter(r => agentOf(r) === personaId).map(r => ({ text: clip(r.text), rank: rank(r) })).sort((a, b) => a.rank - b.rank).map(r => r.text))].slice(0, SAMPLES)
    },
  }
}
