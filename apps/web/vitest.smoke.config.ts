import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["smoke/**/*.smoke.ts"],
    // On a Mac, a Chrome that quits clears the notifications of every other Chrome that a test started.
    fileParallelism: false,
  },
})
