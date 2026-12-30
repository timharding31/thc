import { mkdtempSync } from "node:fs"
import { once } from "node:events"
import { tmpdir } from "node:os"
import path from "node:path"
import { createAdaptorServer } from "@hono/node-server"
import { beforeEach, expect, it, onTestFinished } from "vitest"
import { openSmoke } from "./open"

let mine: Awaited<ReturnType<typeof openSmoke>>
let theirs: Awaited<ReturnType<typeof openSmoke>>

beforeEach(async () => {
  mine = await openSmoke()
  const socket = path.join(mkdtempSync(path.join(tmpdir(), "feedback-")), "s")
  const listener = createAdaptorServer({ fetch: mine.server.feedback.fetch }).listen(socket)
  onTestFinished(() => void listener.close())
  await once(listener, "listening")
  theirs = await openSmoke({ feedbackTo: socket })
})

it("sends feedback from Settings to the other inbox, where it opens a thread", async () => {
  const { page, errors } = theirs
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/settings")
  await page.getByRole("button", { name: "Send feedback" }).click()
  await page.getByRole("textbox", { name: "Feedback" }).fill("Bigger text\n<b>please</b>")
  await page.getByRole("button", { name: "Send", exact: true }).click()
  await page.getByRole("dialog").waitFor({ state: "detached" })
  await page.getByText("Sent", { exact: true }).waitFor()

  await mine.page.setViewportSize({ width: 390, height: 844 })
  await mine.page.goto("/settings")
  await mine.page.getByText("Notifications on this device").waitFor()
  expect(await mine.page.getByRole("button", { name: "Send feedback" }).count()).toBe(0)
  await mine.page.goto("/inbox")
  await mine.page.getByText("<b>please</b>").waitFor()
  await mine.page.getByRole("button", { name: "Discuss" }).click()
  await mine.page.waitForURL(/\/t\//)
  expect(await mine.page.getByRole("textbox").inputValue()).toContain("> Bigger text\n> <b>please</b>\n")
  expect([...errors, ...mine.errors]).toEqual([])
})
