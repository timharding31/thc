import { beforeEach, expect, it } from "vitest"
import { openSmoke } from "./open"

let smoke: Awaited<ReturnType<typeof openSmoke>>
beforeEach(async () => {
  smoke = await openSmoke()
})

it("makes an agent, dresses its cat, and edits it later", async () => {
  const { page, errors } = smoke
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  await page.getByRole("button", { name: "New agent" }).click()
  await page.getByRole("textbox", { name: "Name" }).fill("Caddie")
  await page.getByRole("radio", { name: "Golfer" }).click()
  await page.getByRole("tab", { name: "Hats" }).click()
  await page.getByRole("radio", { name: "Hard hat" }).click()
  await page.getByRole("tab", { name: "Work" }).click()

  const stage = page.getByRole("button", { name: "Poke the cat" })
  expect(await stage.locator("[data-prop=club]").count()).toBe(1)
  await stage.click()
  await stage.locator("[data-scream]").waitFor()
  await stage.locator("[data-cat]:not([data-scream])").waitFor()

  await page.getByRole("button", { name: "Save" }).click()
  await page.getByRole("button", { name: "Caddie Napping" }).waitFor()
  await page.reload()
  const caddie = page.getByRole("button", { name: "Caddie Napping" })
  // A tap picks the agent and stays on Home.
  await caddie.click()
  await page.getByRole("textbox", { name: "Message Caddie" }).waitFor()
  await caddie.click({ delay: 700 })
  await page.getByRole("tab", { name: "Hats" }).click()
  expect(await page.getByRole("radio", { name: "Hard hat" }).getAttribute("aria-checked")).toBe("true")
  expect(errors).toEqual([])
})

it("shows three and a half agents in one row that scrolls, with New agent at the end", async () => {
  const { page, server, errors } = smoke
  const { personas } = (await (await server.app.request("/api/bootstrap")).json()) as { personas: { look: object }[] }
  for (const name of ["Meals", "Code", "Shopping"]) {
    const body = JSON.stringify({ name, role: "", look: personas[0].look, systemPrompt: "", defaultAssumptions: [], starters: [] })
    await server.app.request("/api/personas", { method: "POST", headers: { "X-THC": "1", "Content-Type": "application/json" }, body })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  const tile = (name: string) => page.getByRole("button", { name })
  await tile("Shopping Napping").waitFor()
  const boxes = await Promise.all(["Hermes Napping", "Shopping Napping", "New agent"].map(async n => (await tile(n).boundingBox())!))
  expect(boxes[1].y).toBe(boxes[0].y)
  expect((390 - boxes[1].x) / boxes[1].width).toBeCloseTo(0.5, 1)
  expect(boxes[2].x).toBeGreaterThan(390)

  // Picking the half-hidden agent brings all of it into view.
  await tile("Shopping Napping").click({ position: { x: 10, y: 60 } })
  await page.waitForFunction(() => document.querySelector("[aria-pressed=true]")!.getBoundingClientRect().right <= innerWidth)
  await tile("Shopping Napping").click({ button: "right" })
  await page.waitForURL("**/agents/*")
  expect(errors).toEqual([])
})
