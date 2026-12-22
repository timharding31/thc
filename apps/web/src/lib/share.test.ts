import { expect, it } from "vitest"
import { shareText } from "./share"

it("joins the shared fields and drops repeats", () => {
  const join = (fields: Record<string, string>) => {
    const form = new FormData()
    for (const [name, value] of Object.entries(fields)) form.set(name, value)
    return shareText(form)
  }
  const url = "https://example.com/a"
  expect(join({ title: "Soup", text: "Try this", url })).toBe(`Soup\nTry this\n${url}`)
  expect(join({ title: "", text: ` ${url} ` })).toBe(url)
  expect(join({ title: url, text: url, url })).toBe(url)
  expect(join({ title: "Soup", text: `Soup\n${url}`, url })).toBe(`Soup\n${url}`)
  // Part of a word or of a longer link is not a repeat.
  expect(join({ title: "Art", text: `Article ${url}`, url: "https://example.com" })).toBe(`Art\nArticle ${url}\nhttps://example.com`)
  expect(join({})).toBe("")
})
