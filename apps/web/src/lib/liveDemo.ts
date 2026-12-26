import { CANVAS_TOOL, encodeMessage, foldTranscript, RENDER_TOOL, type TranscriptRow } from "@thc/gen-ui/protocol"
import { COSTUMES } from "../components/cat/costumes"
import type { Persona, Thread } from "./api"
import { reduceLive, startLive, type RunEvent } from "./transcript"

/** The script of the live demo. Everything on its screen follows from one clock, in ms, so a pause can stop it anywhere. */

export const DEMO_PERSONAS: Persona[] = [
  { id: "hermes", name: "Hermes", role: "General coordinator", look: COSTUMES[0].look, defaultAssumptions: [], starters: [] },
  { id: "meals", name: "Meals", role: "Meal plans and recipes", look: COSTUMES[1].look, defaultAssumptions: [], starters: [] },
  { id: "code", name: "Code", role: "Repos, specs and PRs", look: COSTUMES[2].look, defaultAssumptions: [], starters: [] },
]
export const DEMO_AGENT = DEMO_PERSONAS[1]

const thread = (id: string, title: string, personaId: string, minutesAgo: number): Thread => ({
  id, title, personaId, preview: "", model: "claude-opus-5-6", source: "app", updatedAt: Date.now() / 1000 - minutesAgo * 60,
  running: false, unread: false, pinned: false, archived: false, parentId: null,
})
export const DEMO_THREAD = thread("demo-dinners", "Dinners for this week", DEMO_AGENT.id, 0)
export const DEMO_RECENT = [
  thread("demo-1", "Review the search pull request", "code", 24),
  thread("demo-2", "Compare two flights to Lisbon", "hermes", 180),
  thread("demo-3", "Freezer meals for next month", "meals", 1500),
]

const PROMPT = "Plan dinners for this week"
const FOLLOW_UP = "Make Thursday"
const COMPLETION = " vegetarian and add a shopping list"
const MS_PER_CHAR = 60

const PICK_AGENT = 1500
const TYPE_PROMPT = 2400
const SEND = 4800
const CARDS = 8000
const CHOOSE = 12_000
const CANVAS = 15_500
const OPEN_CANVAS = 18_500
const CLOSE_CANVAS = 22_500
const TYPE_FOLLOW_UP = 24_000
const SUGGEST = 25_300
const ACCEPT = 27_300
export const DEMO_END = 29_000

const CARD_SPEC = {
  root: "root",
  elements: {
    root: { type: "Stack", props: {}, children: ["dinners", "time", "cost", "style"] },
    dinners: { type: "MetricCard", props: { label: "Dinners", value: "4" } },
    time: { type: "MetricCard", props: { label: "Longest cook", value: "35 min" } },
    cost: { type: "MetricCard", props: { label: "Groceries", value: "$62", delta: "-$9 on last week", trend: "down" } },
    style: {
      type: "ChoiceCard",
      props: {
        question: "Which direction this week?",
        options: [
          { id: "comfort", label: "Cozy and warm", description: "Soups, noodles and a tray bake" },
          { id: "fresh", label: "Light and fresh", description: "Bowls, fish and crunchy salads" },
          { id: "pantry", label: "Use up the pantry", description: "Mostly what you already have" },
        ],
      },
    },
  },
}

const CANVAS_INPUT = {
  canvas_id: "week-plan",
  title: "Week plan",
  kind: "table",
  columns: [{ key: "day", label: "Day" }, { key: "dish", label: "Dish" }, { key: "minutes", label: "Minutes", type: "number" }, { key: "done", label: "Prepped", type: "checkbox" }],
  rows: [
    { id: "mon", cells: { day: "Monday", dish: "Salmon rice bowls", minutes: 25, done: true }, alternatives: { dish: ["Tuna poke"] } },
    { id: "tue", cells: { day: "Tuesday", dish: "Soba noodle salad", minutes: 20, done: false }, alternatives: { dish: ["Summer rolls"] } },
    { id: "wed", cells: { day: "Wednesday", dish: "Miso cod and greens", minutes: 30, done: false }, alternatives: { dish: ["Lemon chicken"] } },
    { id: "thu", cells: { day: "Thursday", dish: "Chicken larb cups", minutes: 25, done: false }, alternatives: { dish: ["Crispy tofu larb"] } },
  ],
}

type Beat = { at: number } & ({ row: TranscriptRow } | { run: 0 | 1; event: Omit<RunEvent, "seq" | "timestamp"> })

const row = (at: number, role: string, content: string | null, tool?: { id: string; name: string; args: object }): Beat => ({
  at,
  row: {
    id: at, role, content, tool_call_id: null, tool_name: null, timestamp: at / 1000,
    tool_calls: tool ? [{ id: tool.id, function: { name: tool.name, arguments: JSON.stringify(tool.args) } }] : null,
  },
})
const emit = (at: number, run: 0 | 1, event: string, rest: Partial<RunEvent> = {}): Beat => ({ at, run, event: { event, ...rest } })
const tool = (from: number, to: number, run: 0 | 1, name: string, id: string, preview = ""): Beat[] => [
  emit(from, run, "tool.started", { tool: name, tool_call_id: id, preview }),
  emit(to, run, "tool.completed", { tool: name, tool_call_id: id }),
]
const say = (at: number, run: 0 | 1, text: string): Beat[] =>
  (text.match(/\S+\s*/g) ?? []).map((delta, i) => emit(at + i * 60, run, "message.delta", { delta }))

const BEATS: Beat[] = [
  row(SEND, "user", PROMPT),
  ...tool(SEND + 700, SEND + 1500, 0, "read_file", "pantry", "pantry.md"),
  ...tool(SEND + 1600, SEND + 2300, 0, "web_search", "recipes", "weeknight dinners under 35 minutes"),
  ...say(SEND + 2400, 0, "Four dinners fit your week. Pick a direction and I will build the plan."),
  row(CARDS, "assistant", null, { id: "cards", name: RENDER_TOOL, args: CARD_SPEC }),
  ...tool(CARDS, CARDS + 100, 0, RENDER_TOOL, "cards"),
  emit(CARDS + 900, 0, "run.completed"),
  row(CHOOSE, "user", encodeMessage([{ card: "cards", element: "style", action: "choose", options: ["fresh"] }], "Which direction this week? Light and fresh")),
  ...tool(CHOOSE + 700, CHOOSE + 1700, 1, "read_file", "favorites", "recipes/favorites.md"),
  ...say(CHOOSE + 1900, 1, "Light and fresh it is. Here is the week, with a swap ready for each night."),
  row(CANVAS, "assistant", null, { id: "canvas", name: CANVAS_TOOL, args: CANVAS_INPUT }),
  ...tool(CANVAS, CANVAS + 100, 1, CANVAS_TOOL, "canvas"),
  emit(CANVAS + 900, 1, "run.completed"),
].toSorted((a, b) => a.at - b.at)

/** The thread after its first `seen` beats. */
export function demoThread(seen: number) {
  const beats = BEATS.slice(0, seen)
  const rows = beats.flatMap(b => ("row" in b ? [b.row] : []))
  const replies = ([0, 1] as const).map(run =>
    beats.reduce((live, b, seq) => ("run" in b && b.run === run ? reduceLive(live, { ...b.event, seq, timestamp: b.at / 1000 }) : live), startLive(`demo-run-${run}`)),
  )
  const asked = rows.filter(r => r.role === "user")
  return { asked, replies, state: foldTranscript(rows), busy: asked.length > 0 && !replies[asked.length - 1].ended }
}

interface Tap {
  at: number
  target: string
}

const typed = (text: string, elapsed: number) => text.slice(0, Math.max(0, Math.floor(elapsed / MS_PER_CHAR)))

/** What is on the screen at `t`. A desktop opens the canvas by itself. On a phone the user opens and closes it. */
export function demoFrame(t: number, desktop: boolean) {
  const taps: Tap[] = [
    { at: PICK_AGENT, target: `[data-agent="${DEMO_AGENT.id}"]` },
    { at: SEND, target: '[aria-label="Send"]' },
    { at: CHOOSE, target: '[role="radio"]:nth-child(2)' },
    ...(desktop ? [] : [{ at: OPEN_CANVAS, target: "[data-canvas-row]" }, { at: CLOSE_CANVAS, target: '[aria-label="Close canvas"]' }]),
  ]
  const inThread = t >= SEND
  return {
    inThread,
    agentId: t >= PICK_AGENT ? DEMO_AGENT.id : DEMO_PERSONAS[0].id,
    seen: BEATS.filter(b => b.at <= t).length,
    draft: !inThread ? typed(PROMPT, t - TYPE_PROMPT) : t >= ACCEPT ? FOLLOW_UP + COMPLETION : typed(FOLLOW_UP, t - TYPE_FOLLOW_UP),
    ghost: t >= SUGGEST && t < ACCEPT ? COMPLETION : "",
    accepting: t >= ACCEPT - 300 && t < ACCEPT + 500,
    canvasOpen: desktop ? t >= CANVAS : t >= OPEN_CANVAS && t < CLOSE_CANVAS,
    /** The tap that the pointer is on its way to, or has just made. */
    tap: taps.find(p => t >= p.at - 900 && t < p.at + 300),
  }
}
