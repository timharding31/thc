import { beforeEach, expect, it } from "vitest"
import { openSmoke, session } from "./open"

let smoke: Awaited<ReturnType<typeof openSmoke>>
beforeEach(async () => {
  smoke = await openSmoke()
})

it("archives a thread, finds it in the archive and restores it to Home", async () => {
  const { page, hermes, errors } = smoke
  hermes.sessions.set("s1", session("s1", { title: "Dinner ideas" }))
  // Home offers search only while it lists a thread.
  hermes.sessions.set("s2", session("s2", { title: "Another thread" }))
  const link = page.getByRole("main").getByRole("link", { name: "Dinner ideas" })

  await page.goto("/")
  await link.click()
  await page.getByRole("button", { name: "Thread menu" }).click()
  await page.getByRole("menuitem", { name: "Archive" }).click()
  await page.waitForURL(url => url.pathname === "/")
  await link.waitFor({ state: "detached" })

  await page.getByRole("main").getByRole("button", { name: "Search threads" }).click()
  const palette = page.getByRole("dialog", { name: "Threads" })
  await palette.getByRole("button", { name: "Archived threads" }).click()
  await palette.getByRole("button", { name: "Restore Dinner ideas" }).click()
  await palette.getByText("No archived threads").waitFor()
  await page.keyboard.press("Escape")
  await link.waitFor()
  expect(errors).toEqual([])
})
