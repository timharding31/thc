import { parseCanvas, type Canvas } from "@thc/gen-ui/canvas"
import { parseSpec } from "@thc/gen-ui/catalog"
import type { CardAction, CardState } from "@thc/gen-ui/protocol"
import type { RunEvent } from "./transcript"

function mustSpec(input: unknown) {
  const result = parseSpec(input)
  if (!result.ok) throw new Error(`Invalid demo spec: ${result.errors.join("; ")}`)
  return result.value
}

function mustCanvas(input: unknown): Canvas {
  const result = parseCanvas(input)
  if (!result.ok) throw new Error(`Invalid demo canvas: ${result.errors.join("; ")}`)
  return result.value
}

export const DEMO_DISPLAY_SPEC = mustSpec({
  root: "root",
  elements: {
    root: { type: "Stack", props: { direction: "vertical" }, children: ["metrics", "details", "table"] },
    metrics: { type: "Stack", props: { direction: "horizontal" }, children: ["m1", "m2", "m3"] },
    m1: { type: "MetricCard", props: { label: "Active threads", value: "4", delta: "+1 today", trend: "up" } },
    m2: { type: "MetricCard", props: { label: "Median TTFR", value: "310ms", delta: "-45ms", trend: "down" } },
    m3: { type: "MetricCard", props: { label: "Catalog", value: "8", delta: "flat Zod", trend: "flat" } },
    details: {
      type: "Section",
      props: { title: "Runtime" },
      children: ["kv"],
    },
    kv: {
      type: "KeyValueList",
      props: {
        items: [
          { label: "Host", value: "lab (Tailscale Serve)" },
          { label: "State store", value: "Hermes transcript" },
          { label: "Portals", value: "Scoped to ThemeRoot" },
        ],
      },
    },
    table: {
      type: "DataTable",
      props: {
        columns: [
          { key: "pkg", label: "Package" },
          { key: "role", label: "Layer" },
          { key: "components", label: "Count", align: "right" },
          { key: "react", label: "React-free" },
        ],
        rows: [
          { pkg: "@thc/ui", role: "Base UI primitives", components: 7, react: false },
          { pkg: "@thc/gen-ui/catalog", role: "Zod schemas", components: 8, react: true },
          { pkg: "@thc/gen-ui/react", role: "json-render registry", components: 8, react: false },
        ],
      },
    },
  },
})

export const DEMO_INTERACTIVE_SPEC = mustSpec({
  root: "root",
  elements: {
    root: { type: "Stack", props: { direction: "vertical" }, children: ["assumptions", "confirm", "q1", "q2"] },
    assumptions: {
      type: "AssumptionStrip",
      props: {
        items: [
          { id: "scope", label: "Scope", value: "PR only" },
          { id: "checks", label: "Checks", value: "lint + typecheck + test" },
          { id: "theme", label: "Surface", value: "Tonal hairline" },
        ],
      },
    },
    confirm: {
      type: "ConfirmCard",
      props: {
        title: "Deploy THC to lab?",
        consequence: "Rebuilds from origin/main and restarts the container for ~5 seconds.",
        details: [
          { label: "Ref", value: "origin/main" },
          { label: "Rollback", value: "Automatic on healthcheck fail" },
        ],
        confirmLabel: "Deploy",
      },
    },
    q1: {
      type: "ChoiceCard",
      props: {
        question: "Renderer to benchmark next?",
        options: [
          { id: "json-render", label: "Vercel json-render", description: "Flat element tree + Zod catalog" },
          { id: "a2ui", label: "Google A2UI 1.0", description: "Adjacency list + separated data model" },
        ],
        multiple: false,
      },
    },
    q2: {
      type: "ChoiceCard",
      props: {
        question: "Checks to run in the playground?",
        options: [
          { id: "portals", label: "Base UI portal token scoping" },
          { id: "keyboard", label: "Keyboard navigation" },
          { id: "replay", label: "SSE transcript replay" },
        ],
        multiple: true,
      },
    },
  },
})

export const DEMO_CANVASES: Canvas[] = [
  mustCanvas({
    canvas_id: "demo-week-plan",
    title: "Week plan",
    kind: "table",
    columns: [
      { key: "day", label: "Day", type: "text" },
      { key: "dish", label: "Dish", type: "text" },
      { key: "done", label: "Prepped", type: "checkbox" },
    ],
    rows: [
      { id: "mon", cells: { day: "Mon", dish: "Yuzu udon", done: true }, alternatives: { dish: ["Salmon bowls", "Soba noodle salad"] } },
      { id: "tue", cells: { day: "Tue", dish: "Sheet-pan chicken", done: false }, alternatives: { dish: ["Turkey meatballs", "Miso cod"] } },
      { id: "wed", cells: { day: "Wed", dish: "Crispy tofu tacos", done: false }, alternatives: { dish: ["Black bean bowls", "Veggie bibimbap"] } },
    ],
  }),
  mustCanvas({
    canvas_id: "demo-spec",
    title: "Design notes",
    kind: "document",
    body: [
      "### Two-layer contract",
      "",
      "- **Layer 1 (`@thc/ui`):** Base UI primitives and `@hh/brand` + Tokyo Night tokens.",
      "- **Layer 2 (`@thc/gen-ui`):** 8 flat Zod-typed components for runtime agents.",
      "",
      "Edit this document to see the queued `[[thc {...}]]` diff.",
    ].join("\n"),
  }),
  mustCanvas({
    canvas_id: "demo-architecture",
    title: "Architecture",
    kind: "diagram",
    body: [
      "flowchart LR",
      "  subgraph phone[Phone]",
      "    app[THC web app]",
      "  end",
      "  subgraph server[Home server]",
      "    api[THC API] --> db[(SQLite)]",
      "    hermes{{Hermes Agent}}",
      "  end",
      "  app -->|messages and edits| api",
      "  api -->|runs| hermes",
      "  hermes -.->|cards and canvases| api",
    ].join("\n"),
  }),
]

const T0 = 1_766_376_000

export const DEMO_SSE_EVENTS: RunEvent[] = [
  { seq: 1, event: "tool.started", timestamp: T0, tool: "read_file", preview: "packages/gen-ui/src/catalog.ts", tool_call_id: "c1" },
  { seq: 2, event: "tool.completed", timestamp: T0 + 0.4, tool: "read_file", tool_call_id: "c1" },
  { seq: 3, event: "subagent.start", timestamp: T0 + 0.5, subagent_id: "sub1", goal: "Check Base UI portal scoping across all 4 themes" },
  { seq: 4, event: "tool.started", timestamp: T0 + 0.8, tool: "terminal", preview: "pnpm check", tool_call_id: "c2" },
  { seq: 5, event: "tool.completed", timestamp: T0 + 2.6, tool: "terminal", tool_call_id: "c2" },
  { seq: 6, event: "subagent.complete", timestamp: T0 + 2.9, subagent_id: "sub1" },
  { seq: 7, event: "message.delta", timestamp: T0 + 3.0, delta: "All 8 catalog components validated and " },
  { seq: 8, event: "message.delta", timestamp: T0 + 3.2, delta: "`pnpm check` passed across every package." },
  { seq: 9, event: "run.completed", timestamp: T0 + 3.3 },
]

export function initialCardState(spec: CardState["spec"]): CardState {
  return { spec, decisions: {}, assumptions: {} }
}

export function applyDemoAction(state: CardState, actions: CardAction[]): CardState {
  let decisions = state.decisions
  let assumptions = state.assumptions
  for (const action of actions) {
    if (action.action === "assume") {
      assumptions = {
        ...assumptions,
        [action.element]: { ...assumptions[action.element], [action.item]: action.value },
      }
    } else {
      decisions = { ...decisions, [action.element]: action }
    }
  }
  return { ...state, decisions, assumptions }
}
