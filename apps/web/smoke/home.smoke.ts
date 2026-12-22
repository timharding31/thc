import { beforeEach, expect, it } from "vitest"
import { openSmoke, session } from "./open"

let smoke: Awaited<ReturnType<typeof openSmoke>>
beforeEach(async () => {
  smoke = await openSmoke()
})

it("opens Home, then a thread with its table canvas", async () => {
  const { page, hermes, errors } = smoke
  const plan = {
    canvas_id: "plan", title: "Week plan", kind: "table",
    columns: [{ key: "day", label: "Day" }, { key: "dish", label: "Dish" }],
    rows: [{ id: "tue", cells: { day: "Tuesday", dish: "Lentil soup" } }],
  }
  hermes.sessions.set("s1", session("s1", { title: "Dinner ideas" }))
  hermes.messages.set("s1", [
    { id: 1, role: "user", content: "Plan dinner", tool_calls: null, tool_call_id: null, tool_name: null, timestamp: 1 },
    {
      id: 2, role: "assistant", content: "Here is the plan.", tool_call_id: null, tool_name: null, timestamp: 2,
      tool_calls: [{ id: "c1", function: { name: "mcp__thc__set_canvas", arguments: JSON.stringify(plan) } }],
    },
  ])

  await page.goto("/")
  await page.getByRole("button", { name: "Hermes", exact: true }).waitFor()
  await page.getByRole("main").getByRole("link", { name: "Dinner ideas" }).click()

  await page.getByText("Here is the plan.").waitFor()
  const canvas = page.getByRole("region", { name: "Canvas" })
  await canvas.getByRole("heading", { name: "Week plan" }).waitFor()
  expect(await canvas.getByRole("textbox", { name: "Dish" }).inputValue()).toBe("Lentil soup")
  expect(errors).toEqual([])
})
