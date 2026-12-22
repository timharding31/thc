import { beforeEach, expect, it } from "vitest"
import { openSmoke, session } from "./open"

let smoke: Awaited<ReturnType<typeof openSmoke>>
beforeEach(async () => {
  smoke = await openSmoke()
})

async function openDiagram(body: string, path = "/t/s1") {
  const { page, hermes } = smoke
  hermes.sessions.set("s1", session("s1"))
  hermes.messages.set("s1", [
    {
      id: 1, role: "assistant", content: "Here it is.", tool_call_id: null, tool_name: null, timestamp: 1,
      tool_calls: [{ id: "c1", function: { name: "mcp__thc__set_canvas", arguments: JSON.stringify({ canvas_id: "flow", title: "Flow", kind: "diagram", body }) } }],
    },
  ])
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
