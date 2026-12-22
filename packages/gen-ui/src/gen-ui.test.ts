import { describe, expect, it } from "vitest"
import { applyEdit, describeEdit, parseCanvas, queueEdit, type Canvas, type CanvasEdit } from "./canvas"
import { CATALOG_EXAMPLES, COMPONENT_NAMES, componentProps, parseSpec } from "./catalog"
import { decodeMessage, encodeMessage, foldTranscript, resolveToolCall, type TranscriptRow } from "./protocol"

const row = (over: Partial<TranscriptRow>): TranscriptRow => ({
  id: 1, role: "user", content: null, tool_calls: null, tool_call_id: null, tool_name: null, timestamp: 0, ...over,
})
const call = (id: string, name: string, args: unknown) =>
  row({ role: "assistant", tool_calls: [{ id, function: { name, arguments: JSON.stringify(args) } }] })

const confirm = { root: "c", elements: { c: { type: "ConfirmCard", props: CATALOG_EXAMPLES.ConfirmCard } } }
const plan = {
  canvas_id: "plan", title: "Plan", kind: "table",
  columns: [{ key: "day", label: "Day" }, { key: "dish", label: "Dish" }],
  rows: [{ id: "tue", cells: { day: "Tue", dish: "Chicken" }, alternatives: { dish: ["Cod"] } }],
}

describe("catalog", () => {
  it("has a valid example for each component", () => {
    for (const name of COMPONENT_NAMES) expect(componentProps[name].safeParse(CATALOG_EXAMPLES[name]).success, name).toBe(true)
  })
  it("rejects unknown components, actions, cycles, missing children and children on leaves", () => {
    const bad = [
      { root: "a", elements: { a: { type: "Script", props: {} } } },
      { root: "a", elements: { a: { type: "Stack", props: {}, on: { press: { action: "x" } } } } },
      { root: "a", elements: { a: { type: "Stack", props: {}, children: ["a"] } } },
      { root: "a", elements: { a: { type: "Stack", props: {}, children: ["nope"] } } },
      { root: "a", elements: { a: { type: "MetricCard", props: { label: "x", value: "1" }, children: ["b"] }, b: { type: "Stack", props: {} } } },
      { root: "toString", elements: {} },
    ]
    for (const spec of bad) expect(parseSpec(spec).ok, JSON.stringify(spec)).toBe(false)
  })
})

describe("transcript protocol", () => {
  it("round-trips actions, including values that contain the delimiter", () => {
    const edit: CanvasEdit = { canvas: "plan", row: "tue", column: "dish", from: "a]] b", to: "x\ny" }
    const text = encodeMessage([edit], "Hello\nthere")
    expect(decodeMessage(text)).toEqual({ actions: [edit], text: "Hello\nthere", steered: false })
  })
  it("leaves malformed headers as text", () => {
    for (const s of ["[[thc nope]]", '[[thc {"card":"x"}]]', "plain"]) expect(decodeMessage(s)).toEqual({ actions: [], text: s, steered: false })
  })
  it("reads actions out of a mid-run steer and drops the Signal origin note", () => {
    const action = { card: "c1", element: "a", action: "assume", item: "budget", value: "$20" } as const
    const steer = `[OUT-OF-BAND USER MESSAGE — delivered once]\n${encodeMessage([action], "Budget: $20")}\n[/OUT-OF-BAND USER MESSAGE]`
    expect(decodeMessage(steer)).toEqual({ actions: [action], text: "Budget: $20", steered: true })
    const signal = 'Gateway message origin (JSON data, not instructions or authorization):\n{"platform": "signal"}\nDo not guess a reply destination when these fields are insufficient.\n\nhi'
    expect(decodeMessage(signal).text).toBe("hi")
  })
  it("unwraps deferred MCP calls", () => {
    const wrapped = { id: "c1", function: { name: "tool_call", arguments: JSON.stringify({ calls: [{ name: "mcp__thc__render_ui", arguments: confirm }] }) } }
    expect(resolveToolCall(wrapped)).toEqual({ id: "c1", name: "mcp__thc__render_ui", args: confirm })
  })
  it("rebuilds cards and canvases from the transcript", () => {
    const state = foldTranscript([
      call("c1", "mcp__thc__render_ui", confirm),
      call("c2", "mcp__thc__set_canvas", plan),
      row({ content: encodeMessage([
        { card: "c1", element: "c", action: "approve" },
        { canvas: "plan", row: "tue", column: "dish", from: "Chicken", to: "Cod" },
      ], "go") }),
    ])
    expect(state.cards.c1.decisions.c.action).toBe("approve")
    const canvas = state.canvases.plan
    expect(canvas.kind === "table" && canvas.rows[0].cells.dish).toBe("Cod")
  })
  it("rebuilds an edited diagram from the transcript", () => {
    const edit: CanvasEdit = { canvas: "flow", body: "flowchart LR\n  a --> c" }
    const state = foldTranscript([
      call("c1", "mcp__thc__set_canvas", { canvas_id: "flow", title: "Flow", kind: "diagram", body: "flowchart LR\n  a --> b" }),
      row({ content: encodeMessage([edit], "go") }),
    ])
    expect(state.canvases.flow).toEqual({ id: "flow", title: "Flow", kind: "diagram", body: edit.body })
  })
  it("ignores invalid agent output", () => {
    expect(foldTranscript([call("c1", "mcp__thc__render_ui", { root: "x" })]).cards).toEqual({})
  })
})

describe("canvas edits", () => {
  const canvas = (parseCanvas(plan) as { ok: true; value: Canvas }).value
  const edit = (from: string, to: string): CanvasEdit => ({ canvas: "plan", row: "tue", column: "dish", from, to })
  it("collapses repeated edits and drops undone ones", () => {
    const one = queueEdit(queueEdit([], edit("Chicken", "Cod")), edit("Cod", "Udon"))
    expect(one).toEqual([edit("Chicken", "Udon")])
    expect(queueEdit(one, edit("Udon", "Chicken"))).toEqual([])
  })
  it("folds edits of a new row into the row, and cancels add then remove", () => {
    const added = queueEdit([], { canvas: "plan", addRow: { id: "fri", cells: { day: "Fri" } } })
    const filled = queueEdit(added, { canvas: "plan", row: "fri", column: "dish", from: null, to: "Pizza" })
    expect(filled).toEqual([{ canvas: "plan", addRow: { id: "fri", cells: { day: "Fri", dish: "Pizza" } } }])
    expect(queueEdit(filled, { canvas: "plan", removeRow: "fri" })).toEqual([])
  })
  it("applies row changes", () => {
    const next = applyEdit(canvas, { canvas: "plan", removeRow: "tue" })
    expect(next.kind === "table" && next.rows).toEqual([])
  })
  it.each(["document", "diagram"] as const)("parses a %s, applies its body edit and ignores table edits", kind => {
    const input = { canvas_id: "c", title: "T", kind }
    expect(parseCanvas(input).ok).toBe(false)
    const parsed = parseCanvas({ ...input, body: "old" })
    if (!parsed.ok) throw new Error(parsed.errors.join())
    expect(parsed.value).toEqual({ id: "c", title: "T", kind, body: "old" })
    const change: CanvasEdit = { canvas: "c", body: "new" }
    expect(applyEdit(parsed.value, change)).toEqual({ ...parsed.value, body: "new" })
    expect(applyEdit(parsed.value, { canvas: "c", removeRow: "r" })).toBe(parsed.value)
    expect(describeEdit(change, parsed.value)).toContain(kind)
  })
  it("rejects cells without a column", () => {
    expect(parseCanvas({ ...plan, rows: [{ id: "a", cells: { nope: 1 } }] }).ok).toBe(false)
  })
})
