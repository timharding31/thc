import { describe, expect, it } from "vitest"
import { classifySwipe, remainingGhost } from "./autocomplete"

describe("remainingGhost", () => {
  const suggestion = { base: "Can you ", ghost: "check the logs?" }

  it("returns the full ghost at the base text", () => {
    expect(remainingGhost("Can you ", suggestion)).toBe("check the logs?")
  })

  it("shrinks smoothly as the user types through the suggestion", () => {
    expect(remainingGhost("Can you ch", suggestion)).toBe("eck the logs?")
    expect(remainingGhost("Can you check the logs?", suggestion)).toBe("")
  })

  it("clears on mismatch or backspace before base", () => {
    expect(remainingGhost("Can you fix", suggestion)).toBe("")
    expect(remainingGhost("Can yo", suggestion)).toBe("")
    expect(remainingGhost("Can you ", null)).toBe("")
  })
})

describe("classifySwipe", () => {
  it("accepts a deliberate right swipe and dismisses a left swipe", () => {
    expect(classifySwipe(48, 4)).toBe("accept")
    expect(classifySwipe(-48, 6)).toBe("dismiss")
  })

  it("ignores short drags and vertical scrolling", () => {
    expect(classifySwipe(20, 0)).toBeNull()
    expect(classifySwipe(40, 40)).toBeNull()
    expect(classifySwipe(10, 60)).toBeNull()
  })
})
