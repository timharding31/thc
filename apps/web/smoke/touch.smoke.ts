import { RENDER_TOOL } from "@thc/gen-ui/protocol"
import type { Page } from "playwright-core"
import { beforeEach, expect, it } from "vitest"
import { canvasRow, openSmoke, row, session } from "./open"

let smoke: Awaited<ReturnType<typeof openSmoke>>
beforeEach(async () => {
  smoke = await openSmoke()
  await smoke.page.setViewportSize({ width: 390, height: 780 })
})

/** Waits for every move that ends. The cat's own moves never do. */
const settle = (page: Page) => page.waitForFunction(() => document.getAnimations().every(a => a.effect?.getComputedTiming().endTime === Infinity || a.playState !== "running"))

/** Drags the open sheet by its top edge through `stops`, in px from where it was, and returns how far it is moved before the release. */
async function dragSheet(page: Page, stops: number[]) {
  await settle(page)
  const top = async () => (await page.getByRole("dialog").boundingBox())!.y
  const from = await top()
  await page.mouse.move(195, from + 10)
  await page.mouse.down()
  for (const stop of stops) await page.mouse.move(195, from + 10 + stop, { steps: 8 })
  const moved = (await top()) - from
  await page.mouse.up()
  return moved
}

it("closes a sheet that is dragged down, unless it is dragged back", async () => {
  const { page, hermes, errors } = smoke
  hermes.sessions.set("s1", session("s1"))
  hermes.messages.set("s1", [row(1, "user", "go")])
  await page.goto("/t/s1")
  await page.getByRole("button", { name: "Thread menu" }).click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  const sheet = page.getByRole("dialog", { name: "Delete this thread?" })
  await sheet.getByRole("button", { name: "Cancel" }).waitFor()

  expect(await dragSheet(page, [80, 20])).toBeGreaterThan(8)
  await settle(page)
  expect(await sheet.isVisible()).toBe(true)

  await dragSheet(page, [110])
  await sheet.waitFor({ state: "detached" })
  expect(errors).toEqual([])
})

it("moves the highlight to the tapped tab", async () => {
  const { page, errors } = smoke
  await page.goto("/")
  const bar = page.getByRole("navigation").filter({ visible: true })
  for (const name of ["Settings", "Jobs", "Home"]) {
    const tab = bar.getByRole("link", { name })
    await tab.click()
    await settle(page)
    const [mark, link] = [(await bar.locator("> span > span").boundingBox())!, (await tab.boundingBox())!]
    expect(mark.x + mark.width / 2).toBeCloseTo(link.x + link.width / 2, 0)
  }
  // The made-up Hermes has no jobs, so its 404 is expected.
  expect(errors.filter(e => !e.includes("/api/jobs"))).toEqual([])
})

it("grows a canvas out of its row and closes back into it", async () => {
  const { page, hermes, errors } = smoke
  const plan = { canvas_id: "plan", title: "Week plan", kind: "table", columns: [{ key: "day", label: "Day" }], rows: [{ id: "tue", cells: { day: "Tuesday" } }] }
  hermes.sessions.set("s1", session("s1"))
  // Two rows for one canvas must not end up with the same transition name.
  hermes.messages.set("s1", [row(1, "user", "Plan"), canvasRow(2, "First.", plan), row(3, "user", "Again"), canvasRow(4, "Second.", plan)])
  await page.goto("/t/s1")
  const canvas = page.getByRole("region", { name: "Canvas" })
  const morphing = () => page.evaluate(() => document.getAnimations().some(a => (a.effect as KeyframeEffect).pseudoElement === "::view-transition-group(canvas)"))

  await page.getByRole("main").getByRole("button", { name: "Week plan" }).last().click()
  await expect.poll(morphing, { interval: 20 }).toBe(true)
  await canvas.waitFor()
  await expect.poll(morphing).toBe(false)
  await canvas.getByRole("button", { name: "Close canvas" }).click()
  await expect.poll(morphing, { interval: 20 }).toBe(true)
  await canvas.waitFor({ state: "detached" })
  expect(errors).toEqual([])
})

it("deals a new card once, and not after a reload", async () => {
  const { page, hermes, db, errors } = smoke
  const go = row(1, "user", "go", { timestamp: Date.now() / 1000 })
  const spec = { root: "cost", elements: { cost: { type: "MetricCard", props: { label: "Total", value: "$42" } } } }
  const card = row(2, "assistant", "", { tool_calls: [{ id: "c1", function: { name: RENDER_TOOL, arguments: JSON.stringify(spec) } }] })
  hermes.sessions.set("s1", session("s1"))
  hermes.messages.set("s1", [go])
  hermes.runs.set("r1", { run_id: "r1", status: "running" })
  db.prepare("INSERT INTO runs (run_id, session_id, input, started_at) VALUES ('r1', 's1', 'go', ?)").run(go.timestamp)
  await page.route("**/api/runs/r1/events", route => {
    hermes.messages.set("s1", [go, card, row(3, "tool", "ok", { tool_call_id: "c1", tool_name: RENDER_TOOL })])
    const events = ["tool.started", "tool.completed"].map((event, seq) => ({ event, seq, timestamp: go.timestamp, tool: RENDER_TOOL, tool_call_id: "c1" }))
    return route.fulfill({ contentType: "text/event-stream", body: events.map(e => `data: ${JSON.stringify(e)}\n\n`).join("") })
  })
  await page.addInitScript(() => {
    const animate = Element.prototype.animate
    Element.prototype.animate = function (...args) {
      if (this.matches("[data-card]")) document.documentElement.dataset.dealt = "yes"
      return animate.apply(this, args)
    }
  })
  const dealt = () => page.locator("html").getAttribute("data-dealt")

  await page.goto("/t/s1")
  await page.getByText("$42").waitFor()
  await settle(page)
  expect(await dealt()).toBe("yes")
  expect(await page.locator("[data-card]").evaluate(el => getComputedStyle(el).opacity)).toBe("1")

  await page.reload()
  await page.getByText("$42").waitFor()
  await settle(page)
  expect(await dealt()).toBeNull()
  expect(errors).toEqual([])
})
