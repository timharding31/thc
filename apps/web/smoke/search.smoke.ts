import { beforeEach, expect, it } from "vitest"
import { openSmoke, session } from "./open"

let smoke: Awaited<ReturnType<typeof openSmoke>>
beforeEach(async () => {
  smoke = await openSmoke()
})

it("finds a thread by a word in the middle of its transcript, below title matches", async () => {
  const { page, hermes, server, errors } = smoke
  const row = (id: number, role: string, content: string) => ({ id, role, content, tool_calls: null, tool_call_id: null, tool_name: null, timestamp: id })
  hermes.sessions.set("s1", session("s1", { title: "Dinner ideas", preview: "Plan dinner" }))
  hermes.messages.set("s1", [row(1, "user", "Plan dinner"), row(2, "assistant", "Toast the <b>cardamom</b> first."), row(3, "user", "Thanks")])
  hermes.sessions.set("s2", session("s2", { title: "Cardamom prices" }))
  hermes.messages.set("s2", [row(1, "user", "What does cardamom cost?")])
  await server.threads.get("s1")
  await server.threads.get("s2")

  await page.goto("/")
  await page.getByRole("main").getByRole("button", { name: "Search threads" }).click()
  const palette = page.getByRole("dialog", { name: "Threads" })
  const input = palette.getByRole("searchbox", { name: "Search threads" })
  await input.fill("cardamom")
  await palette.getByText("Toast the <b>cardamom</b> first.").waitFor()
  const results = palette.getByRole("button", { name: /Cardamom prices|Dinner ideas/ })
  expect(await results.count()).toBe(2)
  expect(await results.first().textContent()).toContain("Cardamom prices")

  await input.press("ArrowDown")
  await input.press("Enter")
  await page.waitForURL("**/t/s1")
  await page.getByText("Thanks").waitFor()
  expect(errors).toEqual([])
})
