import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"
import { flushComments } from "./comments.ts"
import type { SpecFile } from "./spec.ts"

/**
 * loop.sh runs this in place of `claude`. At that moment no agent is editing the checkout, so waiting comments can be committed.
 * loop.sh has already built the prompt, so comments on the issue being worked on are added to it here.
 */
const { RUNNER_DIR: dir = "", RUNNER_SLUG: slug = "", RUNNER_QUEUE: queue = "", RUNNER_CLAUDE = "claude" } = process.env
const args = process.argv.slice(2)

try {
  const comments = flushComments({ dir, slug, queue })
  // Only the call that implements an issue sets a permission mode. The other one reviews a diff.
  if (comments.length && args.includes("--permission-mode")) {
    const spec = JSON.parse(readFileSync(path.join(dir, "specs", slug, "spec.json"), "utf8")) as SpecFile
    const claimed = new Set(spec.issues?.filter(i => i.status === "claimed").map(i => i.id))
    const mine = comments.filter(c => claimed.has(c.issueId)).map(c => c.text)
    if (mine.length) args.push(`${args.pop()}\n\nNew comments from the user on this ticket, already committed to its body file:\n\n${mine.join("\n\n")}`)
  }
} catch (err) {
  // The comments stay in the queue. This text must stay out of the output that loop.sh parses as JSON.
  console.error(JSON.stringify({ type: "runner", error: `Comments were not added: ${(err as Error).message}` }))
}

const { status, error } = spawnSync(RUNNER_CLAUDE, args, { stdio: "inherit" })
if (error) console.error(error.message)
process.exit(status ?? 1)
