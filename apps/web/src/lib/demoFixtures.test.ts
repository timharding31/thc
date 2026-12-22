import { applyEdit } from "@thc/gen-ui/canvas"
import { COMPONENT_NAMES } from "@thc/gen-ui/catalog"
import { describe, expect, it } from "vitest"
import {
  applyDemoAction,
  DEMO_CANVASES,
  DEMO_DISPLAY_SPEC,
  DEMO_INTERACTIVE_SPEC,
  DEMO_SSE_EVENTS,
  initialCardState,
} from "./demoFixtures"
import { reduceLive, startLive } from "./transcript"

describe("demoFixtures", () => {
  it("covers all 8 Gen-UI catalog components", () => {
    const types = new Set([
      ...Object.values(DEMO_DISPLAY_SPEC.elements).map(e => e.type),
      ...Object.values(DEMO_INTERACTIVE_SPEC.elements).map(e => e.type),
    ])
    for (const name of COMPONENT_NAMES) {
      expect(types.has(name)).toBe(true)
    }
  })

  it("folds interactive card actions into local CardState", () => {
    let state = initialCardState(DEMO_INTERACTIVE_SPEC)
    state = applyDemoAction(state, [
      { card: "demo", element: "confirm", action: "approve" },
      { card: "demo", element: "assumptions", action: "assume", item: "scope", value: "PR + deploy" },
    ])
    expect(state.decisions.confirm).toEqual({ card: "demo", element: "confirm", action: "approve" })
    expect(state.assumptions.assumptions?.scope).toBe("PR + deploy")
  })

  it("includes an editable canvas of each kind", () => {
    const [table] = DEMO_CANVASES
    expect(DEMO_CANVASES.map(c => c.kind)).toEqual(["table", "document", "diagram"])
    const edited = applyEdit(table, { canvas: table.id, row: "tue", column: "dish", from: "Sheet-pan chicken", to: "Miso cod" })
    expect(edited.kind === "table" && edited.rows.find(r => r.id === "tue")?.cells.dish).toBe("Miso cod")
  })

  it("replays recorded SSE events through reduceLive", () => {
    const final = DEMO_SSE_EVENTS.reduce(reduceLive, startLive("demo-run"))
    expect(final.ended?.status).toBe("completed")
    expect(final.turn.steps).toHaveLength(3)
    expect(final.turn.steps.every(s => s.status === "done")).toBe(true)
    expect(final.turn.parts).toEqual([
      { kind: "text", key: "s7", text: "All 8 catalog components validated and `pnpm check` passed across every package." },
    ])
  })
})
