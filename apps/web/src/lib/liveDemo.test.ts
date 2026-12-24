import { describe, expect, it } from "vitest"
import { DEMO_END, demoFrame, demoThread } from "./liveDemo"

describe.each([true, false])("the live demo, desktop %s", desktop => {
  it("goes from Home to an accepted suggestion", () => {
    expect(demoFrame(0, desktop)).toMatchObject({ inThread: false, seen: 0, draft: "", canvasOpen: false })
    const frames = Array.from({ length: DEMO_END / 50 + 1 }, (_, i) => demoFrame(i * 50, desktop))
    const suggested = frames.findLast(f => f.ghost)!
    const end = frames.at(-1)!
    expect(end.draft).toBe(suggested.draft + suggested.ghost)
    expect(frames.some(f => f.canvasOpen)).toBe(true)

    const { state, replies, busy } = demoThread(end.seen)
    // A spec or canvas that does not validate is missing here.
    expect(state.cards.cards.decisions.style).toMatchObject({ action: "choose" })
    expect(state.canvasOrder).toHaveLength(1)
    expect(replies.map(r => r.ended?.status)).toEqual(["completed", "completed"])
    expect(busy).toBe(false)
  })
})
