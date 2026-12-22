import { mkdtemp, readdir, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import type { Page } from "playwright-core"
import { beforeEach, expect, it, onTestFinished, vi } from "vitest"
import { openSmoke } from "./open"

let smoke: Awaited<ReturnType<typeof openSmoke>>
let uploadDir: string
beforeEach(async ({ task }) => {
  uploadDir = await mkdtemp(path.join(tmpdir(), "thc-share-"))
  onTestFinished(() => rm(uploadDir, { recursive: true }))
  smoke = await openSmoke({ uploadDir: task.name.includes("uploads are off") ? "" : uploadDir })
  await smoke.page.goto("/")
  await smoke.page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  // The worker must control the page before a form post can reach it.
  await smoke.page.waitForFunction(() => navigator.serviceWorker.controller !== null)
})

/** Submits the form that the manifest describes, as Android's share sheet does. */
async function share(page: Page, fields: { title?: string; text?: string; url?: string }, files: { name: string; body: string; size?: number }[]) {
  const loaded = page.waitForEvent("load")
  await page.evaluate(
    async ({ fields, files }) => {
      const { share_target: target } = await (await fetch("/manifest.webmanifest")).json()
      const form = Object.assign(document.createElement("form"), { action: target.action, method: target.method, enctype: target.enctype })
      for (const [field, value] of Object.entries(fields)) form.append(Object.assign(document.createElement("textarea"), { name: target.params[field], value }))
      const picked = new DataTransfer()
      for (const f of files) picked.items.add(new File([f.body.padEnd(f.size ?? 0)], f.name))
      const input = Object.assign(document.createElement("input"), { type: "file", multiple: true, name: target.params.files[0].name })
      input.files = picked.files
      form.append(input)
      document.body.append(form)
      form.submit()
    },
    { fields, files },
  )
  await loaded
}

const composer = (page: Page) => page.getByRole("textbox", { name: "Message Hermes" })
const attachments = (page: Page) => page.getByRole("list", { name: "Attachments" }).getByRole("listitem")
const keptShares = (page: Page) => page.evaluate(async () => (await (await caches.open("thc-share")).keys()).length)

it("adds a share to the draft, and uploads its files only when the user sends", async () => {
  const { page, hermes, errors } = smoke
  const posts: string[] = []
  page.on("request", r => {
    if (r.method() === "POST" && r.url().includes("/api/")) posts.push(new URL(r.url()).pathname)
  })
  await composer(page).fill("Look at this")
  await share(page, { title: "Soup", text: "Soup https://example.com/soup", url: "https://example.com/soup" }, [
    { name: "photo.png", body: "png" },
    { name: "private.txt", body: "secret" },
  ])

  await attachments(page).filter({ hasText: "photo.png" }).waitFor()
  const draft = "Look at this\nSoup https://example.com/soup"
  expect(await composer(page).inputValue()).toBe(draft)
  expect(new URL(page.url()).search).toBe("")
  expect(await keptShares(page)).toBe(0)
  await page.getByRole("button", { name: "Remove private.txt" }).click()
  expect(await attachments(page).count()).toBe(1)
  expect(posts).toEqual([])
  expect(await readdir(uploadDir)).toEqual([])

  await page.getByRole("button", { name: "Send", exact: true }).click()
  await page.waitForURL("**/t/new0")
  const saved = await readdir(uploadDir)
  expect(saved).toHaveLength(1)
  expect(await readFile(path.join(uploadDir, saved[0]), "utf8")).toBe("png")
  expect(hermes.inputs).toEqual([`${draft}\nMEDIA:${path.join(uploadDir, saved[0])}`])

  // The share was taken once, so neither Home nor a reload brings it back.
  await page.goto("/")
  await page.reload()
  await composer(page).waitFor()
  expect(await composer(page).inputValue()).toBe("")
  expect(errors).toEqual([])
})

it("sends nothing when an upload fails, and keeps the text and the file", async () => {
  const { page, hermes, errors } = smoke
  await share(page, { text: "Too big" }, [{ name: "big.bin", body: "", size: 26 * 1024 * 1024 }])
  await attachments(page).waitFor()
  await page.getByRole("button", { name: "Send", exact: true }).click()
  await page.getByRole("alert").filter({ hasText: "Files can be up to 25 MB" }).waitFor()
  expect(await attachments(page).innerText()).toContain("big.bin")
  expect(await composer(page).inputValue()).toBe("Too big")
  expect(hermes.sessions.size).toBe(0)
  // Chrome logs the refused upload itself.
  expect(errors.splice(0)).toEqual([expect.stringContaining("413")])

  await page.getByRole("button", { name: "Remove big.bin" }).click()
  await page.getByRole("button", { name: "Send", exact: true }).click()
  await page.waitForURL("**/t/new0")
  expect(hermes.inputs).toEqual(["Too big"])
  expect(errors).toEqual([])
})

it("clears the draft of a message that goes out after the user left Home", async () => {
  const { page, hermes, errors } = smoke
  await share(page, { text: "Slow photo" }, [{ name: "photo.png", body: "png" }])
  await attachments(page).waitFor()
  let finishUpload = () => {}
  const uploading = new Promise<void>(resolve => (finishUpload = resolve))
  await page.route("**/api/uploads", async route => {
    await uploading
    await route.continue()
  })
  await page.getByRole("button", { name: "Send", exact: true }).click()
  await page.getByRole("link", { name: "Inbox" }).first().click()
  await page.waitForURL("**/inbox")
  finishUpload()
  await page.waitForURL("**/t/new0")
  expect(hermes.inputs).toHaveLength(1)
  await page.goto("/")
  await composer(page).waitFor()
  expect(await composer(page).inputValue()).toBe("")
  expect(errors).toEqual([])
})

it("keeps the text and says so when uploads are off", async () => {
  const { page, errors } = smoke
  await share(page, { text: "Only text" }, [{ name: "photo.png", body: "png" }])
  await page.getByRole("alert").filter({ hasText: "Uploads are off" }).waitFor()
  expect(await composer(page).inputValue()).toBe("Only text")
  expect(await attachments(page).count()).toBe(0)
  expect(errors).toEqual([])
})

it("says so when the shared content cannot be read", async () => {
  const { page, errors } = smoke
  const loaded = page.waitForEvent("load")
  await page.evaluate(() => {
    const form = Object.assign(document.createElement("form"), { action: "/share", method: "POST", enctype: "text/plain" })
    document.body.append(form)
    form.submit()
  })
  await loaded
  await page.getByRole("alert").filter({ hasText: "could not be read" }).waitFor()
  expect(new URL(page.url()).search).toBe("")
  expect(errors).toEqual([])
})

it("keeps a share that Home has not taken when the service worker updates", async () => {
  const { page, context, errors } = smoke
  const shell = await page.evaluate(async () => {
    const [current] = await caches.keys()
    const form = new FormData()
    form.set("text", "Still here")
    await (await caches.open("thc-share")).put("/share/waiting", new Response(form))
    await caches.open("thc-shell-v0")
    return current
  })
  // The handler that a new version runs when it takes over.
  await context.serviceWorkers()[0].evaluate(() => {
    globalThis.dispatchEvent(new (globalThis as unknown as { ExtendableEvent: typeof Event }).ExtendableEvent("activate"))
  })
  await vi.waitFor(async () => expect((await page.evaluate(() => caches.keys())).sort()).toEqual(["thc-share", shell]))
  await page.goto("/?share=kept")
  await vi.waitFor(async () => expect(await composer(page).inputValue()).toBe("Still here"))
  expect(errors).toEqual([])
})
