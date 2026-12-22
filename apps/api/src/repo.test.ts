import { readFileSync } from "node:fs"
import { expect, it } from "vitest"

const read = (file: string) => readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8")

it("pins the same pnpm version in CI and in the image", () => {
  const image = /pnpm@([\d.]+)/.exec(read("Dockerfile"))?.[1]
  const ci = /pnpm\/action-setup@\S+\s+with:\s+version: ([\d.]+)/.exec(read(".github/workflows/check.yml"))?.[1]
  expect(ci, "Set the version in .github/workflows/check.yml to the one in Dockerfile").toBe(image)
  expect(image).toBeDefined()
})
