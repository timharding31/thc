import { mkdtempSync } from "node:fs"
import { once } from "node:events"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import path from "node:path"
import { text } from "node:stream/consumers"
import type { Run, SpecList } from "@thc/runner/types"
import { beforeEach, expect, it, onTestFinished } from "vitest"
import { openSmoke } from "./open"

const issue = { outcome: null, attempts: [] }
const base: Run = {
  id: "1", kind: "run", repo: "me/app", slug: "plan-openings", title: "Plan openings", startedAt: Date.now() / 1000 - 4000, endedAt: null, stopping: false, outcome: null, reason: null,
  cost: 8.2, maxCost: 30, prUrl: null, activity: ["Bash  pnpm test", "<b>not markup</b>"],
  issues: [
    { ...issue, id: "a", title: "Read the doors", state: "done", outcome: "Doors are read from the plan" },
    { ...issue, id: "b", title: "Draw the openings on the plan and in the room view", state: "claimed", attempts: [{ reason: "verification failed", detail: "pnpm test exited 1" }] },
    { ...issue, id: "c", title: "Open the pull request", state: "blocked" },
  ],
}
const list: SpecList = {
  specs: [
    { repo: "me/app", slug: "plan-openings", title: "Plan openings", sha: "abcdef1234", updatedAt: Date.now() / 1000 - 90, done: 1, total: 3, waitsFor: [] },
    { repo: "me/app", slug: "wall-colors", title: "Wall colors", sha: "abcdef1234", updatedAt: Date.now() / 1000 - 90, done: 0, total: 2, waitsFor: [] },
  ],
  unplanned: [
    { repo: "me/app", slug: "room-realism", title: "Room realism", sha: "fedcba9876", updatedAt: Date.now() / 1000, done: 0, total: 0, waitsFor: [] },
    { repo: "me/app", slug: "daylight", title: "Daylight", sha: "fedcba9876", updatedAt: Date.now() / 1000, done: 0, total: 0, waitsFor: ["Room realism", "Wall colors"] },
    { repo: "me/app", slug: "shared-walls", title: "Shared walls", sha: "fedcba9876", updatedAt: Date.now() / 1000, done: 0, total: 0, waitsFor: ["Wall colors"] },
  ],
  merged: [{ repo: "me/app", prUrl: null, specs: [{ slug: "photo-pick", title: "Photo pick", open: ["Open the pull request"] }, { slug: "clipper", title: "Clipper", open: [] }] }],
  defaultCost: 50, issuesCost: 20, maxCost: 100,
}
let runs: Run[]
let archivePr: string | null
let posts: unknown[]
let smoke: Awaited<ReturnType<typeof openSmoke>>

beforeEach(async () => {
  runs = []
  posts = []
  archivePr = null
  const socket = path.join(mkdtempSync(path.join(tmpdir(), "runs-")), "s")
  const runner = createServer(async (req, res) => {
    if (req.method === "POST") {
      posts.push([req.url, JSON.parse(await text(req))])
      if (req.url === "/start") runs = [base]
      if (req.url === "/archive") archivePr = "https://github.com/me/app/pull/2"
      if (req.url === "/issues") runs = [...runs, { ...base, id: "2", kind: "issues", slug: "room-realism", title: "Room realism", issues: [], activity: [], endedAt: Date.now() / 1000, outcome: "stuck", reason: "Which rooms have daylight?" }]
      if (req.url === "/stop") runs = [{ ...base, activity: [], endedAt: Date.now() / 1000, outcome: "stuck", reason: "Tests failed", prUrl: "https://github.com/me/app/pull/1" }]
    }
    res.end(JSON.stringify(req.url === "/runs" ? { runs } : req.url === "/specs" ? { ...list, merged: list.merged.map(m => ({ ...m, prUrl: archivePr })) } : { ok: true }))
  }).listen(socket)
  onTestFinished(() => void runner.close())
  await once(runner, "listening")
  smoke = await openSmoke({ runnerSocket: socket })
})

it("starts a spec, comments on an issue and stops the run", async () => {
  const { page, errors } = smoke
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  await page.getByRole("link", { name: "Runs" }).click()
  await page.getByRole("button", { name: "Start" }).first().click()
  await page.getByLabel("Spending cap").fill("30")
  await page.getByRole("button", { name: "Start run" }).click()

  await page.getByText("1 of 3 done").waitFor()
  await page.getByRole("dialog").waitFor({ state: "detached" })
  await page.getByRole("button", { name: "Details" }).click()
  await page.getByText("<b>not markup</b>").waitFor()
  await page.getByRole("button", { name: /Draw the openings/ }).click()
  await page.getByText("pnpm test exited 1").waitFor()
  await page.getByLabel("Comment").fill("Use the arc from the plan")
  await page.getByRole("button", { name: "Comment" }).click()
  // The sheet goes back to the list of issues.
  await page.getByRole("button", { name: /Read the doors/ }).waitFor()
  await page.keyboard.press("Escape")
  await page.getByRole("dialog").waitFor({ state: "detached" })
  await page.getByRole("button", { name: "Stop" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Stop" }).click()
  await page.getByText("Tests failed").waitFor()
  await page.getByRole("link", { name: "Pull request" }).waitFor()
  await page.getByRole("dialog").waitFor({ state: "detached" })

  expect(posts).toEqual([
    ["/start", { repo: "me/app", slug: "plan-openings", sha: "abcdef1234", maxCost: 30 }],
    ["/comment", { id: "1", issueId: "b", text: "Use the arc from the plan" }],
    ["/stop", { id: "1" }],
  ])
  expect(errors).toEqual([])
})

it("has issues written during a build, and shows what Claude asks", async () => {
  const { page, errors } = smoke
  runs = [base]
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/runs")
  await page.getByText("1 of 3 done").waitFor()
  // The repo's other spec waits for the build, and the one being built is not offered.
  expect(await page.getByRole("button", { name: "Start" }).evaluateAll(all => all.map(b => (b as HTMLButtonElement).disabled))).toEqual([true])
  await page.getByRole("button", { name: "Write issues" }).click()
  const sheet = page.getByRole("dialog", { name: "Room realism" })
  await sheet.getByLabel("Note").fill("Keep the built-ins")
  await sheet.getByRole("button", { name: "Write issues" }).click()
  await page.getByText("Which rooms have daylight?").waitFor()
  await page.getByRole("dialog").waitFor({ state: "detached" })
  // The spec is still there to try again with an answer.
  await page.getByRole("button", { name: "Write issues" }).waitFor()
  expect(posts).toEqual([["/issues", { repo: "me/app", slug: "room-realism", sha: "fedcba9876", maxCost: 20, note: "Keep the built-ins" }]])
  expect(errors).toEqual([])
})

it("shows the order of specs that wait, and archives merged ones", async () => {
  const { page, errors } = smoke
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/runs")
  const waiting = page.locator("section", { has: page.getByRole("heading", { name: "Waiting" }) })
  await waiting.waitFor()
  expect(await waiting.getByRole("heading", { level: 3 }).allTextContents()).toEqual(["Shared walls", "Daylight"])
  expect(await waiting.getByRole("button").count()).toBe(0)
  await page.getByRole("button", { name: "Archive" }).click()
  await page.getByText("Marks as done: Open the pull request").waitFor()
  await page.getByRole("checkbox", { name: "Clipper" }).uncheck()
  await page.getByRole("button", { name: "Open pull request" }).click()
  await page.getByRole("link", { name: "Pull request to archive specs" }).waitFor()
  expect(posts).toEqual([["/archive", { repo: "me/app", slugs: ["photo-pick"] }]])
  expect(errors).toEqual([])
})
