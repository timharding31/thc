import { parseCanvas } from "@thc/gen-ui/canvas"
import { parseSpec } from "@thc/gen-ui/catalog"
import { CANVAS_TOOL, decodeMessage, RENDER_TOOL, resolveToolCall, type TranscriptRow, type UserAction } from "@thc/gen-ui/protocol"
import type { FinishedRun } from "./api"

/** What the thread draws. Saved rows and live run events both reduce to this. */

export interface Step {
  id: string
  name: string
  preview: string
  status: "running" | "done" | "error"
  seconds: number | null
}

export interface ClarifyAnswer {
  question: string
  answer: string | null
}

export type Part =
  | { kind: "text"; key: string; text: string }
  | { kind: "card"; key: string; callId: string }
  | { kind: "canvas"; key: string; callId: string }
  | { kind: "answers"; key: string; answers: ClarifyAnswer[] }
  | { kind: "steer"; key: string; text: string; actions: UserAction[] }

export type Turn =
  | { role: "user"; key: string; text: string; actions: UserAction[]; at: number }
  | { role: "agent"; key: string; parts: Part[]; steps: Step[]; at: number }

type AgentTurn = Extract<Turn, { role: "agent" }>

const agentTurn = (key: string, at: number): AgentTurn => ({ role: "agent", key, parts: [], steps: [], at })

function previewArgs(args: unknown): string {
  if (!args || typeof args !== "object") return ""
  const values = args as Record<string, unknown>
  const first = values.command ?? values.path ?? values.query ?? values.url ?? Object.values(values).find(v => typeof v === "string")
  return (Array.isArray(first) ? first.join(", ") : typeof first === "string" ? first : "").replace(/\s+/g, " ").slice(0, 300)
}

function parseAnswers(args: unknown, result: string | null): ClarifyAnswer[] {
  const questions = (args as { questions?: { question?: string }[] } | undefined)?.questions ?? []
  let responses: { question?: string; user_response?: unknown }[] = []
  try {
    responses = (JSON.parse(result ?? "") as { responses?: typeof responses }).responses ?? []
  } catch {
    // An interrupted clarify has no JSON result.
  }
  return questions.map((q, i) => {
    const answer = responses[i]?.user_response
    return { question: q.question ?? "", answer: Array.isArray(answer) ? answer.join(", ") : typeof answer === "string" ? answer : null }
  })
}

/** Hermes wraps results from MCP and web tools in a warning to the model. */
const unwrapResult = (content: string) => content.replace(/^<untrusted_tool_result[^>]*>[\s\S]*?\n\n/, "")
const failed = (content: string | null) => /^\s*\{\s*"(error"\s*:\s*"[^"]|success"\s*:\s*false)/.test(unwrapResult(content ?? ""))

export function buildTurns(rows: TranscriptRow[]): Turn[] {
  const turns: Turn[] = []
  const results = new Map(rows.filter(r => r.role === "tool" && r.tool_call_id).map(r => [r.tool_call_id!, r]))
  let current: AgentTurn | null = null

  for (const row of rows) {
    if (row.role === "user") {
      const { actions, text, steered } = decodeMessage(row.content ?? "")
      if (steered && current) {
        current.parts.push({ kind: "steer", key: `r${row.id}`, text, actions })
      } else if (text.trim() || actions.length) {
        turns.push({ role: "user", key: `r${row.id}`, text, actions, at: row.timestamp })
        current = null
      }
      continue
    }
    if (row.role !== "assistant") continue
    if (!current) {
      current = agentTurn(`r${row.id}`, row.timestamp)
      turns.push(current)
    }
    if (row.content?.trim()) current.parts.push({ kind: "text", key: `r${row.id}`, text: row.content.trim() })
    for (const raw of row.tool_calls ?? []) {
      const call = resolveToolCall(raw)
      const result = results.get(call.id)
      const rejected = (call.name === RENDER_TOOL && !parseSpec(call.args).ok) || (call.name === CANVAS_TOOL && !parseCanvas(call.args).ok)
      const bad = rejected || failed(result?.content ?? null)
      if (call.name === RENDER_TOOL && !bad) current.parts.push({ kind: "card", key: call.id, callId: call.id })
      else if (call.name === CANVAS_TOOL && !bad) current.parts.push({ kind: "canvas", key: call.id, callId: call.id })
      else if (call.name === "clarify") {
        current.parts.push({ kind: "answers", key: call.id, answers: parseAnswers(call.args, result?.content ?? null) })
      } else {
        current.steps.push({
          id: call.id,
          name: call.name,
          preview: previewArgs(call.args),
          status: bad ? "error" : "done",
          seconds: result ? Math.max(0, result.timestamp - row.timestamp) : null,
        })
      }
    }
  }
  return turns
}

export interface RunEvent {
  event: string
  seq: number
  timestamp: number
  delta?: string
  text?: string
  tool?: string
  preview?: string
  tool_call_id?: string
  error?: boolean | string
  already_streamed?: boolean
  pending_steer?: string
  goal?: string
  subagent_id?: string
  prompt_id?: string
}

export interface LiveRun {
  seq: number
  turn: AgentTurn
  startedTools: Record<string, number>
  ended: { status: string; error: string | null; pendingSteer: string | null } | null
}

export const startLive = (runId: string): LiveRun => ({ seq: -1, turn: agentTurn(runId, 0), startedTools: {}, ended: null })

export function reduceLive(state: LiveRun, e: RunEvent): LiveRun {
  // A reconnect replays events already seen.
  if (e.seq <= state.seq) return state
  const next: LiveRun = { ...state, seq: e.seq, turn: { ...state.turn, at: state.turn.at || e.timestamp } }
  const { turn } = next
  const callId = e.tool_call_id ?? `seq${e.seq}`

  if (e.event === "message.delta" && e.delta) {
    const last = turn.parts.at(-1)
    turn.parts =
      last?.kind === "text"
        ? [...turn.parts.slice(0, -1), { ...last, text: last.text + e.delta }]
        : [...turn.parts, { kind: "text", key: `s${e.seq}`, text: e.delta.trimStart() }]
  } else if (e.event === "message.interim" && e.text && !e.already_streamed) {
    turn.parts = [...turn.parts, { kind: "text", key: `s${e.seq}`, text: e.text.trim() }]
  } else if (e.event === "tool.started") {
    next.startedTools = { ...state.startedTools, [callId]: e.timestamp }
    if (e.tool === RENDER_TOOL) turn.parts = [...turn.parts, { kind: "card", key: callId, callId }]
    else if (e.tool === CANVAS_TOOL) turn.parts = [...turn.parts, { kind: "canvas", key: callId, callId }]
    else if (e.tool !== "clarify") {
      turn.steps = [...turn.steps, { id: callId, name: e.tool ?? "tool", preview: e.preview ?? "", status: "running", seconds: null }]
    }
  } else if (e.event === "tool.completed") {
    const began = state.startedTools[callId]
    turn.steps = turn.steps.map(s =>
      s.id === callId ? { ...s, status: e.error ? "error" : "done", seconds: began ? Math.max(0, e.timestamp - began) : null } : s,
    )
  } else if (e.event === "subagent.start") {
    const id = e.subagent_id ?? callId
    turn.steps = [...turn.steps, { id, name: "subagent", preview: e.goal ?? e.preview ?? "", status: "running", seconds: null }]
    next.startedTools = { ...state.startedTools, [id]: e.timestamp }
  } else if (e.event === "subagent.complete") {
    const id = e.subagent_id
    turn.steps = turn.steps.map(s =>
      id && s.id === id ? { ...s, status: "done", seconds: Math.max(0, e.timestamp - (state.startedTools[id] ?? e.timestamp)) } : s,
    )
  } else if (/^run\.(completed|failed|cancelled|interrupted)$/.test(e.event)) {
    next.ended = {
      status: e.event.slice(4),
      error: typeof e.error === "string" ? e.error : null,
      pendingSteer: e.pending_steer ?? null,
    }
  }
  return next
}

/** True for a user row that can be the message that started the run. */
const mayStart = (row: TranscriptRow, run: { input: string; startedAt: number }) =>
  row.role === "user" && row.content === run.input && row.timestamp >= run.startedAt - 10

/** Splits off the rows a live run has already saved, because its event stream draws them. */
export function rowsBeforeRun(rows: TranscriptRow[], run: { input: string; startedAt: number }): { rows: TranscriptRow[]; saved: boolean } {
  const at = rows.findLastIndex(r => mayStart(r, run))
  return at < 0 ? { rows, saved: false } : { rows: rows.slice(0, at + 1), saved: true }
}

export interface Usage {
  input: number
  output: number
}

/**
 * Token counts by agent turn key. `runs` must be oldest first: each takes the first row with its text
 * that no earlier run took, so repeated messages keep their own counts.
 */
export function turnUsage(rows: TranscriptRow[], turns: Turn[], runs: FinishedRun[]): Map<string, Usage> {
  const usage = new Map<string, Usage>()
  const taken = new Set<number>()
  for (const run of runs) {
    const row = rows.find(r => mayStart(r, run) && !taken.has(r.id))
    if (!row) continue
    taken.add(row.id)
    const at = turns.findIndex(t => t.key === `r${row.id}`)
    const reply = at < 0 ? undefined : turns[at + 1]
    if (reply?.role === "agent" && run.inputTokens !== null && run.outputTokens !== null) {
      usage.set(reply.key, { input: run.inputTokens, output: run.outputTokens })
    }
  }
  return usage
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 })

export const tokens = (count: number): string => compact.format(count)

export function toolLabel(name: string): string {
  return name.replace(/^mcp__/, "").replace(/__/g, " · ").replace(/_/g, " ")
}

export function duration(seconds: number): string {
  if (seconds < 10) return `${seconds.toFixed(1)}s`
  if (seconds < 60) return `${Math.round(seconds)}s`
  return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`
}

/** Splits agent text into markdown and MEDIA:/path lines. */
export function splitMedia(text: string): ({ kind: "markdown"; text: string } | { kind: "media"; path: string })[] {
  const out: ReturnType<typeof splitMedia> = []
  let buffer: string[] = []
  let fenced = false
  const flush = () => {
    if (buffer.join("").trim()) out.push({ kind: "markdown", text: buffer.join("\n") })
    buffer = []
  }
  for (const line of text.split("\n")) {
    if (/^\s*```/.test(line)) fenced = !fenced
    const media = !fenced && /^\s*MEDIA:(\/\S.*?)\s*$/.exec(line)
    if (media) {
      flush()
      out.push({ kind: "media", path: media[1] })
    } else buffer.push(line)
  }
  flush()
  return out
}

/**
 * Cuts markdown where a new top-level paragraph or heading starts, so a streamed reply re-parses only its last block.
 * Lists, quotes, tables, HTML and indented lines are never cut from what precedes them.
 */
export function splitBlocks(markdown: string): string[] {
  // Link references and footnotes apply to the whole text.
  if (/^ {0,3}\[[^\]]+\]:/m.test(markdown)) return [markdown]
  const blocks: string[] = []
  let start = 0
  let at = 0
  let fence = ""
  let blank = false
  for (const line of markdown.split("\n")) {
    const mark = /^\s*(?:(?:[-*+]|\d+[.)])\s+|>\s?)*(`{3,}|~{3,})(.*)$/.exec(line)
    if (!fence && blank && at > start && (/^[\p{L}"'([]/u.test(line) || /^(#{1,6} |\*\*|`[^`])/.test(line))) {
      blocks.push(markdown.slice(start, at))
      start = at
    }
    if (mark && !fence) fence = mark[1]
    else if (mark && mark[1].startsWith(fence) && !mark[2].trim()) fence = ""
    blank = !line.trim()
    at += line.length + 1
  }
  blocks.push(markdown.slice(start))
  return blocks
}
