import { beforeEach, expect, it } from "vitest"
import { openSmoke } from "./open"

let smoke: Awaited<ReturnType<typeof openSmoke>>
beforeEach(async () => {
  smoke = await openSmoke()
})

it.each([{ width: 390, height: 780 }, { width: 1280, height: 800 }])("plays the live demo at $width px, and pauses where it is", async size => {
  const { page, hermes, errors } = smoke
  await page.clock.install()
  await page.setViewportSize(size)
  await page.goto("/settings")
  await page.getByRole("link", { name: "Dev demo" }).waitFor()
  await page.getByRole("link", { name: "Live demo" }).click()
  const box = page.locator("form textarea")

  // The stage is inert, so the one control is all that a user can reach.
  await page.getByRole("button", { name: "Play" }).waitFor()
  expect(await page.locator("button:not([inert] *), a:not([inert] *)").count()).toBe(1)

  await page.getByRole("button", { name: "Play" }).click()
  await page.clock.runFor(3500)
  await page.getByRole("button", { name: "Pause" }).click()
  const draft = await box.inputValue()
  expect("Plan dinners for this week".startsWith(draft) && draft.length > 3).toBe(true)
  await page.clock.runFor(5000)
  expect(await box.inputValue()).toBe(draft)

  await page.getByRole("button", { name: "Play" }).click()
  await page.clock.runFor(8200)
  await page.locator("[data-card]").getByText("Light and fresh").waitFor()
  await page.clock.runFor(8600)
  await page.locator("[data-canvas-pane]").getByText("Week plan").waitFor()
  await page.clock.runFor(10_300)
  expect(await box.inputValue()).toBe("Make Thursday vegetarian and add a shopping list")

  await page.getByRole("button", { name: "Play" }).click()
  await page.locator('[data-agent="hermes"][aria-pressed="true"]').waitFor()
  expect(hermes.inputs).toEqual([])
  expect(errors).toEqual([])
})
