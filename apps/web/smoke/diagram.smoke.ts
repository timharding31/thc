import type { Page } from "playwright-core"
import { beforeEach, expect, it } from "vitest"
import { canvasRow, openSmoke, session } from "./open"

let smoke: Awaited<ReturnType<typeof openSmoke>>
beforeEach(async () => {
  smoke = await openSmoke()
})

async function openDiagram(body: string, path = "/t/s1") {
  const { page, hermes } = smoke
  hermes.sessions.set("s1", session("s1"))
  hermes.messages.set("s1", [canvasRow(1, "Here it is.", { canvas_id: "flow", title: "Flow", kind: "diagram", body })])
  await page.goto(path)
  return page.getByRole("region", { name: "Canvas" })
}

it("draws the demo diagram in the colors of each theme", async () => {
  const { page, errors } = smoke
  await page.goto("/demo")
  await page.getByRole("combobox", { name: "Canvas" }).selectOption("Architecture")
  const drawing = page.getByRole("img", { name: "Architecture" })
  await drawing.getByText("THC web app").waitFor()

  const themes = page.getByRole("radiogroup", { name: "Theme" }).getByRole("radio")
  const seen = new Set<string>()
  for (const theme of await themes.all()) {
    await theme.click()
    // The page's own text color, read as a pixel, is what the node labels must use.
    const strong = await page.evaluate(() => {
      const paint = document.createElement("canvas").getContext("2d")!
      paint.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--fg-strong").trim()
      paint.fillRect(0, 0, 1, 1)
      return `rgb(${[...paint.getImageData(0, 0, 1, 1).data].slice(0, 3).join(", ")})`
    })
    await expect.poll(() => drawing.getByText("THC web app").evaluate(el => getComputedStyle(el).fill)).toBe(strong)
    seen.add(strong)
  }
  expect(seen.size).toBe(await themes.count())
  expect(errors).toEqual([])
})

it.each(["/t/s1?canvas=flow", "/demo"])("scrolls a wide diagram inside the pane on a phone at %s", async path => {
  const { page, errors } = smoke
  await page.setViewportSize({ width: 390, height: 800 })
  await openDiagram("flowchart LR\n  a[One long label] --> b[Two long label] --> c[Three long label]", path)
  if (path === "/demo") await page.getByRole("combobox", { name: "Canvas" }).selectOption("Architecture")
  const drawing = page.getByRole("img", { name: /^(Flow|Architecture)$/ })
  await drawing.locator("svg").waitFor()
  const sizes = await drawing.evaluate(el => ({ drawn: el.scrollWidth, pane: el.parentElement!.clientWidth }))
  expect(sizes.pane).toBeLessThan(390)
  expect(sizes.drawn).toBeGreaterThan(sizes.pane)
  expect(errors).toEqual([])
})

/** Where a label is, how wide the drawing is, and how far Chrome has zoomed the page itself. */
const view = (page: Page, label: string) =>
  page.getByRole("img", { name: "Flow" }).evaluate((el, text) => {
    const box = [...el.querySelectorAll("text")].find(t => t.textContent === text)!.getBoundingClientRect()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, drawn: el.clientWidth, pane: el.parentElement!.clientWidth, page: visualViewport!.scale }
  }, label)

const GRID = `flowchart TD\n${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `  a${n}[Left ${n}] --> a${n + 1}\n  b${n}[Middle ${n}] --> b${n + 1}\n  c${n}[Right ${n}] --> c${n + 1}\n  d${n}[Far ${n}] --> d${n + 1}`).join("\n")}`

it("zooms a diagram around two fingers, then pans it with one", async () => {
  const { page, errors } = smoke
  await page.setViewportSize({ width: 390, height: 800 })
  const canvas = await openDiagram(GRID, "/t/s1?canvas=flow")
  await canvas.locator("svg text").first().waitFor()
  const touch = await page.context().newCDPSession(page)
  const send = (type: "touchStart" | "touchMove" | "touchEnd", points: [number, number][]) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })

  const before = await view(page, "Middle 3")
  const pinch = (spread: number): [number, number][] => [[before.x - spread, before.y], [before.x + spread, before.y]]
  await send("touchStart", pinch(40))
  for (const spread of [50, 60, 70, 80]) await send("touchMove", pinch(spread))
  await send("touchEnd", [])
  const zoomed = await view(page, "Middle 3")
  expect(zoomed.drawn / before.drawn).toBeCloseTo(2, 1)
  expect(Math.hypot(zoomed.x - before.x, zoomed.y - before.y)).toBeLessThan(3)
  expect(zoomed.page).toBe(1)

  await send("touchStart", [[250, 500]])
  for (const step of [20, 40, 60, 80, 100]) await send("touchMove", [[250 - step, 500 - step]])
  await send("touchEnd", [])
  await expect.poll(async () => (await view(page, "Middle 3")).x).toBeLessThan(zoomed.x - 50)
  await expect.poll(async () => (await view(page, "Middle 3")).y).toBeLessThan(zoomed.y - 50)
  expect(errors).toEqual([])
})

it("zooms a diagram with a trackpad pinch and with buttons, and scrolls it with a plain wheel", async () => {
  const { page, errors } = smoke
  const canvas = await openDiagram(GRID)
  await canvas.locator("svg text").first().waitFor()
  const before = await view(page, "Middle 3")
  await page.mouse.move(before.x, before.y)
  await page.mouse.wheel(0, 40)
  await expect.poll(async () => (await view(page, "Middle 3")).y).toBeCloseTo(before.y - 40, 0)

  await page.mouse.wheel(0, -40)
  await expect.poll(async () => (await view(page, "Middle 3")).y).toBeCloseTo(before.y, 0)
  await page.keyboard.down("Control")
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, -10)
  await page.keyboard.up("Control")
  await expect.poll(async () => (await view(page, "Middle 3")).drawn).toBeGreaterThan(before.drawn * 2)
  const zoomed = await view(page, "Middle 3")
  expect(Math.hypot(zoomed.x - before.x, zoomed.y - before.y)).toBeLessThan(3)
  expect(zoomed.page).toBe(1)

  const whole = () => canvas.getByRole("img", { name: "Flow" }).evaluate(el => {
    const { scrollWidth, clientWidth, scrollHeight, clientHeight } = el.parentElement!
    return scrollWidth <= clientWidth && scrollHeight <= clientHeight
  })
  expect(await whole()).toBe(false)
  await expect
    .poll(async () => {
      await canvas.getByRole("button", { name: "Zoom out" }).click()
      return whole()
    })
    .toBe(true)
  const least = await view(page, "Middle 3")
  await canvas.getByRole("button", { name: "Zoom in" }).click()
  expect((await view(page, "Middle 3")).drawn).toBeGreaterThan(least.drawn)
  expect(errors).toEqual([])
})

it("gives the thread's empty margin to the canvas, and gives it back on close", async () => {
  const { page, errors } = smoke
  await page.setViewportSize({ width: 1731, height: 875 })
  const canvas = await openDiagram(GRID)
  const width = async (name: "main" | "region") =>
    (await (name === "main" ? page.getByRole("main") : canvas).boundingBox())!.width
  await canvas.waitFor()
  const reading = await width("main")
  expect(await width("region")).toBeGreaterThan(reading)
  await canvas.getByRole("button", { name: "Close canvas" }).click()
  await canvas.waitFor({ state: "detached" })
  expect(await width("main")).toBe(reading)
  expect(errors).toEqual([])
})

it("keeps a hostile source inert, and its settings out", async () => {
  const canvas = await openDiagram(
    [
      '%%{init: {"securityLevel": "loose", "htmlLabels": true, "flowchart": {"htmlLabels": true}, "themeCSS": "text { fill: red }", "themeVariables": {"nodeTextColor": "#ff0000"}}}%%',
      "flowchart LR",
      '  a["<img src=x onerror=alert(1)>Bad"] --> b[Docs]',
      '  click a "javascript:alert(1)"',
      '  click b "https://example.com"',
    ].join("\n"),
  )
  const drawing = canvas.getByRole("img", { name: "Flow" })
  await drawing.locator("svg").waitFor()
  expect(await drawing.locator("img, image, foreignObject, script").count()).toBe(0)
  expect(await drawing.locator("a").evaluateAll(links => links.map(a => [a.getAttribute("href"), a.getAttribute("target")]))).toEqual([["https://example.com", "_blank"]])
  expect(await drawing.getByText("Docs").evaluate(el => getComputedStyle(el).fill)).not.toBe("rgb(255, 0, 0)")
  expect(smoke.errors).toEqual([])
})

it("shows the error and the source of a broken diagram, and draws it once the user fixes it", async () => {
  const broken = "flowchart LR\n  a --> ["
  const canvas = await openDiagram(broken)
  await canvas.getByRole("alert").getByText("line 2").waitFor()
  await canvas.getByText(broken, { exact: true }).waitFor()

  await canvas.getByRole("button", { name: "Edit" }).click()
  await canvas.getByRole("textbox", { name: "Flow" }).fill("flowchart LR\n  a --> b[Fixed]")
  await canvas.getByRole("button", { name: "Done" }).click()
  await canvas.getByRole("img", { name: "Flow" }).getByText("Fixed").waitFor()
  expect(await canvas.getByRole("alert").count()).toBe(0)
  expect(smoke.errors).toEqual([])
})
