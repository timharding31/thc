import { beforeEach, expect, it } from "vitest"
import { openSmoke, session } from "./open"

let smoke: Awaited<ReturnType<typeof openSmoke>>
beforeEach(async () => {
  smoke = await openSmoke()
})

it("shows token counts only for the turn whose run has them", async () => {
  const { page, hermes, db, errors } = smoke
  const step = (id: number, call: string) => ({
    id, role: "assistant" as const, content: `Reply ${call}`, tool_call_id: null, tool_name: null, timestamp: id,
    tool_calls: [{ id: call, function: { name: "terminal", arguments: JSON.stringify({ command: "ls" }) } }],
  })
  const ask = (id: number, content: string) => ({ id, role: "user" as const, content, tool_calls: null, tool_call_id: null, tool_name: null, timestamp: id })
  hermes.sessions.set("s1", session("s1"))
  hermes.messages.set("s1", [ask(1, "old"), step(2, "a"), ask(3, "new"), step(4, "b")])
  db.prepare("INSERT INTO runs VALUES ('r1', 's1', 'new', 3, 4, 2900000, 3200)").run()

  await page.goto("/t/s1")
  await page.getByText("Reply b").waitFor()
  const inspectors = page.getByRole("button", { name: /1 step/ })
  expect(await inspectors.last().innerText()).not.toContain("2.9M")
  await inspectors.first().click()
  await inspectors.last().click()

  await page.getByText("2.9M in · 3.2K out").waitFor()
  expect(await page.getByText(/ in · .* out/).count()).toBe(1)
  expect(errors).toEqual([])
})
