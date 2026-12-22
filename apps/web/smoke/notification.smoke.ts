import { createHmac, randomUUID } from "node:crypto"
import type { Worker } from "playwright-core"
import { beforeEach, expect, it, vi } from "vitest"
import { openSmoke, session } from "./open"

let smoke: Awaited<ReturnType<typeof openSmoke>>
beforeEach(async () => {
  smoke = await openSmoke()
})

/**
 * Runs a worker handler and waits for the work it passes to `waitUntil`.
 * Chrome rejects `waitUntil` on an event made by a script, and lets only a real tap focus a window, so both are replaced.
 */
const dispatch = (worker: Worker, event: { push: string } | { tap: string; action: string }) =>
  worker.evaluate(async event => {
    const scope = globalThis as unknown as {
      registration: ServiceWorkerRegistration
      WindowClient: { prototype: { focus: () => Promise<void> } }
      PushEvent: new (type: string, init: { data: string }) => Event
      NotificationEvent: new (type: string, init: { notification: Notification; action: string }) => Event
    }
    scope.WindowClient.prototype.focus = async () => {}
    let made: Event
    if ("push" in event) made = new scope.PushEvent("push", { data: event.push })
    else {
      const notification = (await scope.registration.getNotifications()).find(n => n.title === event.tap)
      if (!notification) throw new Error(`No notification "${event.tap}"`)
      made = new scope.NotificationEvent("notificationclick", { notification, action: event.action })
    }
    const work: Promise<unknown>[] = []
    Object.defineProperty(made, "waitUntil", { value: (p: Promise<unknown>) => work.push(p) })
    globalThis.dispatchEvent(made)
    if (!work.length) throw new Error("The handler did not call waitUntil")
    await Promise.all(work)
  }, event)

const shown = (worker: Worker) =>
  worker.evaluate(async () => {
    const { registration } = globalThis as unknown as { registration: ServiceWorkerRegistration }
    return (await registration.getNotifications()).map(n => ({
      title: n.title,
      body: n.body,
      actions: (n as unknown as { actions: { action: string }[] }).actions.map(a => a.action),
    }))
  })

it("answers an approval from its notification, and reports an answer that fails", async () => {
  const { page, context, hermes, server, db, push, errors } = smoke
  const send = vi.spyOn(push, "send")
  hermes.sessions.set("s1", session("s1"))
  const prompt = (id: string) => ({ kind: "approval" as const, prompt_id: id, execution_generation: 2, choices: ["once", "deny"], command: `rm ${id}` })
  hermes.runs.set("r1", { run_id: "r1", status: "running", pending_controls: ["p1", "p2", "p3", "p4"].map(prompt) })
  db.prepare("INSERT INTO runs (run_id, session_id, input, started_at) VALUES ('r1', 's1', 'go', 1)").run()

  await context.grantPermissions(["notifications"])
  await page.goto("/")
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  const worker = context.serviceWorkers()[0]

  /** Sends the webhook, then hands the worker the push that the server made from it. */
  async function open(id: string) {
    const { kind, prompt_id, execution_generation, ...params } = prompt(id)
    const raw = JSON.stringify({
      hook_event_name: "on_session_prompt", delivery_id: randomUUID(), timestamp: new Date().toISOString(), session_id: "s1",
      extra: { kind, prompt_id, execution_generation, params },
    })
    const signature = "sha256=" + createHmac("sha256", "hook").update(raw).digest("hex")
    await server.app.request("/api/webhooks/hermes", { method: "POST", body: raw, headers: { "X-Hermes-Signature-256": signature } })
    await server.inbox.idle()
    await dispatch(worker, { push: JSON.stringify(send.mock.lastCall![0]) })
    expect(await shown(worker)).toContainEqual({ title: "Approve a command?", body: `rm ${id}`, actions: ["once", "deny"] })
  }
  const answer = (id: string, choice: string) => ({ runId: "r1", body: { request_id: id, execution_generation: 2, choice } })
  const failure = "Your answer did not go through"

  await open("p1")
  await dispatch(worker, { tap: "Approve a command?", action: "once" })
  await open("p2")
  await dispatch(worker, { tap: "Approve a command?", action: "deny" })
  expect(hermes.answers).toEqual([answer("p1", "once"), answer("p2", "deny")])
  expect(await shown(worker)).toEqual([])

  hermes.refuseAnswers = true
  await open("p3")
  await dispatch(worker, { tap: "Approve a command?", action: "once" })
  expect(hermes.answers.slice(2)).toEqual([answer("p3", "once")])
  expect(await shown(worker)).toMatchObject([{ title: failure, actions: [] }])
  await dispatch(worker, { tap: failure, action: "" })
  await page.waitForURL("**/t/s1")

  // A tap on the body opens the thread and answers nothing. Reading the thread closes what is left.
  await page.goto("/")
  await open("p4")
  await dispatch(worker, { tap: "Approve a command?", action: "" })
  await page.waitForURL("**/t/s1")
  await page.goto("/")
  await open("p4")
  await page.getByRole("main").getByRole("link", { name: "Title s1" }).first().click()
  await vi.waitFor(async () => expect(await shown(worker)).toEqual([]))
  expect(hermes.answers).toHaveLength(3)
  expect(errors).toEqual([])
})
