import { beforeEach, expect, it } from "vitest"
import { canvasRow, openSmoke, row, session } from "./open"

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
  hermes.messages.set("s1", [row(1, "user", "Plan dinner"), canvasRow(2, "Here is the plan.", plan)])

  await page.goto("/")
  await page.getByRole("button", { name: "Hermes", exact: true }).waitFor()
  await page.getByRole("main").getByRole("link", { name: "Dinner ideas" }).click()

  await page.getByText("Here is the plan.").waitFor()
  const canvas = page.getByRole("region", { name: "Canvas" })
  await canvas.getByRole("heading", { name: "Week plan" }).waitFor()
  expect(await canvas.getByRole("textbox", { name: "Dish" }).inputValue()).toBe("Lentil soup")
  expect(errors).toEqual([])
})
