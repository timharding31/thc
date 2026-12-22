import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { beforeEach, expect, it, onTestFinished } from "vitest"
import { openSmoke, row, session } from "./open"

// 1x1 valid PNG so the browser decodes the preview without firing onError.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
)

let smoke: Awaited<ReturnType<typeof openSmoke>>
let uploadDir: string
beforeEach(async () => {
  uploadDir = await mkdtemp(path.join(tmpdir(), "thc-lightbox-"))
  onTestFinished(() => rm(uploadDir, { recursive: true }))
  smoke = await openSmoke({ uploadDir })
})

it("previews an attached image above the composer and opens it in the lightbox", async () => {
  const { page, errors } = smoke
  const sample = path.join(uploadDir, "cat.png")
  await writeFile(sample, PNG)

  await page.goto("/")
  await page.locator('input[type="file"]').setInputFiles(sample)

  const list = page.getByRole("list", { name: "Attachments" })
  const thumb = list.getByRole("img", { name: "cat.png" })
  await thumb.waitFor()
  await thumb.click()

  const dialog = page.getByRole("dialog", { name: "Attached images" })
  await dialog.waitFor()
  await page.keyboard.press("Escape")
  await dialog.waitFor({ state: "detached" })
  expect(errors).toEqual([])
})

it("opens a thread image in the lightbox", async () => {
  const { page, hermes, errors } = smoke
  const sample = path.join(uploadDir, "reply.png")
  await writeFile(sample, PNG)
  hermes.sessions.set("s1", session("s1"))
  hermes.messages.set("s1", [row(1, "assistant", `Here it is\nMEDIA:${sample}`)])

  await page.goto("/t/s1")
  const img = page.getByRole("main").getByRole("img", { name: "reply.png" })
  await img.waitFor()
  await img.click()

  const dialog = page.getByRole("dialog", { name: "Message images" })
  await dialog.waitFor()
  await dialog.getByRole("button", { name: "Close" }).click()
  await dialog.waitFor({ state: "detached" })
  expect(errors).toEqual([])
})
