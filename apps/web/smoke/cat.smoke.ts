import { createHmac, randomUUID } from "node:crypto"
import { beforeEach, expect, it } from "vitest"
import { openSmoke, row, session } from "./open"

let smoke: Awaited<ReturnType<typeof openSmoke>>
beforeEach(async () => {
  smoke = await openSmoke()
})

it("shows what the agent is doing on Home and in its thread", async () => {
  const { page, hermes, server, db, errors } = smoke
  const prompt = { kind: "approval" as const, prompt_id: "p1", execution_generation: 2, choices: ["once", "deny"], command: "rm old" }
  const run = { run_id: "r1", status: "running", pending_controls: [prompt] }
  hermes.sessions.set("s1", session("s1"))
  hermes.messages.set("s1", [row(1, "user", "go")])
  hermes.runs.set("r1", run)
  db.prepare("INSERT INTO runs (run_id, session_id, input, started_at) VALUES ('r1', 's1', 'go', 1)").run()
  const raw = JSON.stringify({
    hook_event_name: "on_session_prompt", delivery_id: randomUUID(), timestamp: new Date().toISOString(), session_id: "s1",
    extra: { kind: prompt.kind, prompt_id: "p1", execution_generation: 2, params: { choices: prompt.choices, command: prompt.command } },
  })
  const signature = "sha256=" + createHmac("sha256", "hook").update(raw).digest("hex")
  await server.app.request("/api/webhooks/hermes", { method: "POST", body: raw, headers: { "X-Hermes-Signature-256": signature } })
  await server.inbox.idle()

  await page.setViewportSize({ width: 390, height: 780 })
  await page.goto("/")
  await page.getByRole("button", { name: "Hermes Needs you" }).waitFor()
  run.pending_controls = []
  await page.getByRole("button", { name: "Allow once" }).click()
  await page.getByRole("button", { name: "Hermes Working" }).waitFor()
  expect(await page.getByRole("heading", { name: "Needs your call" }).count()).toBe(0)

  await page.getByRole("main").getByRole("link", { name: "Title s1" }).click()
  const cat = page.locator("form [data-mood]")
  await page.getByRole("status").getByText("Working").waitFor()
  expect(await cat.getAttribute("data-mood")).toBe("working")

  run.status = "completed"
  await page.reload()
  await page.getByRole("button", { name: "Send" }).waitFor()
  expect(await cat.getAttribute("data-mood")).toBe("gone")

  await page.getByRole("button", { name: "Home" }).click()
  await page.getByRole("button", { name: "Hermes Napping" }).waitFor()
  expect(errors).toEqual([])
})
