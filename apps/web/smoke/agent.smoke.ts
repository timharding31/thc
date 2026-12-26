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
  await page.getByRole("button", { name: "Edit Caddie" }).click()
  await page.getByRole("tab", { name: "Hats" }).click()
  expect(await page.getByRole("radio", { name: "Hard hat" }).getAttribute("aria-checked")).toBe("true")
  expect(errors).toEqual([])
})
