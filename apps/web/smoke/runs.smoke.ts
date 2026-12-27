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
  id: "1", repo: "me/app", slug: "plan-openings", title: "Plan openings", startedAt: Date.now() / 1000 - 4000, endedAt: null, stopping: false, outcome: null, reason: null,
  cost: 8.2, maxCost: 30, prUrl: null, activity: ["Bash  pnpm test", "<b>not markup</b>"],
  issues: [
    { ...issue, id: "a", title: "Read the doors", state: "done", outcome: "Doors are read from the plan" },
    { ...issue, id: "b", title: "Draw the openings on the plan and in the room view", state: "claimed", attempts: [{ reason: "verification failed", detail: "pnpm test exited 1" }] },
    { ...issue, id: "c", title: "Open the pull request", state: "blocked" },
  ],
}
const list: SpecList = {
  specs: [{ repo: "me/app", slug: "plan-openings", title: "Plan openings", sha: "abcdef1234", updatedAt: Date.now() / 1000 - 90, done: 1, total: 3 }],
  defaultCost: 50, maxCost: 100,
}
let run: Run | null
let posts: unknown[]
let smoke: Awaited<ReturnType<typeof openSmoke>>

beforeEach(async () => {
  run = null
  posts = []
  const socket = path.join(mkdtempSync(path.join(tmpdir(), "runs-")), "s")
  const runner = createServer(async (req, res) => {
    if (req.method === "POST") {
      posts.push([req.url, JSON.parse(await text(req))])
      if (req.url === "/start") run = base
      if (req.url === "/stop") run = { ...base, activity: [], endedAt: Date.now() / 1000, outcome: "stuck", reason: "Tests failed", prUrl: "https://github.com/me/app/pull/1" }
    }
    res.end(JSON.stringify(req.url === "/run" ? { run } : req.url === "/specs" ? list : { ok: true }))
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
  await page.getByRole("button", { name: "Start" }).click()
  await page.getByLabel("Spending cap").fill("30")
  await page.getByRole("button", { name: "Start run" }).click()

  await page.getByText("1 of 3 done").waitFor()
  await page.getByText("<b>not markup</b>").waitFor()
  await page.getByRole("dialog").waitFor({ state: "detached" })
  await page.getByRole("button", { name: /Draw the openings/ }).click()
  await page.getByText("pnpm test exited 1").waitFor()
  await page.getByLabel("Comment").fill("Use the arc from the plan")
  await page.getByRole("button", { name: "Comment" }).click()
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
