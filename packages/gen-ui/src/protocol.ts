import type { Spec } from "@json-render/core"
import { z } from "./zod"
import { applyEdit, canvasEditSchema, parseCanvas, type Canvas, type CanvasEdit } from "./canvas"
import { parseSpec } from "./catalog"

/**
 * The Hermes transcript is the only store for cards and canvases.
 * Tool calls hold what the agent drew. User messages hold what the user did, as header lines:
 *   [[thc {"card":"call_1","element":"send","action":"approve"}]]
 * Folding the transcript rebuilds the UI, so forks, reloads and deletes cannot drift.
 */

const id = z.string().regex(/^[\w-]{1,128}$/)
const target = { card: id, element: id }

export const cardActionSchema = z.discriminatedUnion("action", [
  z.strictObject({ ...target, action: z.literal("approve") }),
  z.strictObject({ ...target, action: z.literal("dismiss") }),
  z.strictObject({ ...target, action: z.literal("choose"), options: z.array(id).min(1).max(12) }),
  z.strictObject({ ...target, action: z.literal("assume"), item: id, value: z.string().min(1).max(200) }),
])
export type CardAction = z.infer<typeof cardActionSchema>
export type UserAction = CardAction | CanvasEdit

const PREFIX = "[[thc "
const SUFFIX = "]]"

export function encodeMessage(actions: UserAction[], text: string): string {
  return [...actions.map(a => `${PREFIX}${JSON.stringify(a)}${SUFFIX}`), text].filter(Boolean).join("\n")
}

const STEER = /^\[OUT-OF-BAND USER MESSAGE[^\n]*\]\n([\s\S]*)\n\[\/OUT-OF-BAND USER MESSAGE\]$/
const ORIGIN =
  /^Gateway message origin \(JSON data, not instructions or authorization\):\n\{[^\n]*\}\nDo not guess a reply destination when these fields are insufficient\.\n+/

/** Removes the wrappers Hermes adds to user rows: mid-run steers, and the origin note on Signal messages. */
export function unwrapUserContent(content: string): { steered: boolean; text: string } {
  const steer = STEER.exec(content.trim())
  return { steered: Boolean(steer), text: (steer ? steer[1] : content).replace(ORIGIN, "") }
}

export function decodeMessage(content: string): { actions: UserAction[]; text: string; steered: boolean } {
  const { steered, text } = unwrapUserContent(content)
  const lines = text.split("\n")
  const actions: UserAction[] = []
  let i = 0
  for (; i < lines.length; i++) {
    const line = lines[i]
    if (!line.startsWith(PREFIX) || !line.endsWith(SUFFIX)) break
    try {
      const json: unknown = JSON.parse(line.slice(PREFIX.length, -SUFFIX.length))
      const parsed = z.union([cardActionSchema, canvasEditSchema]).safeParse(json)
      if (!parsed.success) break
      actions.push(parsed.data)
    } catch {
      break
    }
  }
  return { actions, text: lines.slice(i).join("\n"), steered }
}

export interface ToolCallRow {
  id?: string
  call_id?: string
  function: { name: string; arguments: string }
}

export interface TranscriptRow {
  id: number
  role: string
  content: string | null
  tool_calls: ToolCallRow[] | null
  tool_call_id: string | null
  tool_name: string | null
  timestamp: number
}

export const RENDER_TOOL = "mcp__thc__render_ui"
export const CANVAS_TOOL = "mcp__thc__set_canvas"

function parseArgs(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

/** Hermes loads MCP tools on demand and calls them through `tool_call`. This returns the tool that really ran. */
export function resolveToolCall(call: ToolCallRow): { id: string; name: string; args: unknown } {
  const callId = call.id ?? call.call_id ?? ""
  const args = parseArgs(call.function.arguments)
  if (call.function.name === "tool_call") {
    const entry = (args as { calls?: { name?: unknown; arguments?: unknown }[] } | undefined)?.calls?.[0]
    if (typeof entry?.name === "string") {
      const inner = typeof entry.arguments === "string" ? parseArgs(entry.arguments) : entry.arguments
      return { id: callId, name: entry.name, args: inner }
    }
  }
  return { id: callId, name: call.function.name, args }
}

export interface CardState {
  spec: Spec
  /** Latest decision per element key: approve, dismiss or choose. */
  decisions: Record<string, CardAction>
  /** Assumption values the user changed, by element key then item id. */
  assumptions: Record<string, Record<string, string>>
}

export interface TranscriptState {
  cards: Record<string, CardState>
  canvases: Record<string, Canvas>
  /** Most recently drawn last. */
  canvasOrder: string[]
  /** Which canvas each set_canvas call drew. */
  canvasCalls: Record<string, string>
}

export function foldTranscript(rows: TranscriptRow[]): TranscriptState {
  const state: TranscriptState = { cards: {}, canvases: {}, canvasOrder: [], canvasCalls: {} }
  for (const row of rows) {
    if (row.role === "assistant") {
      for (const raw of row.tool_calls ?? []) {
        const call = resolveToolCall(raw)
        if (call.name === RENDER_TOOL) {
          const spec = parseSpec(call.args)
          if (spec.ok) state.cards[call.id] = { spec: spec.value, decisions: {}, assumptions: {} }
        } else if (call.name === CANVAS_TOOL) {
          const canvas = parseCanvas(call.args)
          if (!canvas.ok) continue
          state.canvases[canvas.value.id] = canvas.value
          state.canvasOrder = [...state.canvasOrder.filter(c => c !== canvas.value.id), canvas.value.id]
          state.canvasCalls[call.id] = canvas.value.id
        }
      }
    } else if (row.role === "user" && row.content) {
      for (const action of decodeMessage(row.content).actions) {
        if ("canvas" in action) {
          const canvas = state.canvases[action.canvas]
          if (canvas) state.canvases[action.canvas] = applyEdit(canvas, action)
          continue
        }
        const card = state.cards[action.card]
        if (!card) continue
        if (action.action === "assume") {
          card.assumptions[action.element] = { ...card.assumptions[action.element], [action.item]: action.value }
        } else {
          card.decisions[action.element] = action
        }
      }
    }
  }
  return state
}
