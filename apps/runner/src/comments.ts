import { execFileSync } from "node:child_process"
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import type { SpecFile } from "./spec.ts"

/** A checkout, one spec in it, and the directory where comments wait. */
export interface Place {
  dir: string
  slug: string
  queue: string
}
export interface Comment {
  issueId: string
  text: string
}

export const pending = (queue: string) => readdirSync(queue).filter(f => f.endsWith(".json")).sort()

export function enqueue(queue: string, comment: Comment) {
  mkdirSync(queue, { recursive: true })
  const file = path.join(queue, `${Date.now()}-${process.hrtime.bigint()}`)
  writeFileSync(file, JSON.stringify(comment))
  renameSync(file, `${file}.json`)
}

/**
 * Writes the waiting comments into their issue files and commits them.
 * Call it only while no agent works in the checkout: loop.sh fails an issue whose file has uncommitted changes.
 */
export function flushComments({ dir, slug, queue }: Place): Comment[] {
  const files = pending(queue)
  if (!files.length) return []
  const spec = JSON.parse(readFileSync(path.join(dir, "specs", slug, "spec.json"), "utf8")) as SpecFile
  const touched = new Set<string>()
  const comments = files.map(file => {
    const comment = JSON.parse(readFileSync(path.join(queue, file), "utf8")) as Comment
    const body = spec.issues?.find(i => i.id === comment.issueId)?.body
    if (body) {
      const target = path.join("specs", slug, body)
      append(path.join(dir, target), comment.text)
      touched.add(target)
    }
    return comment
  })
  if (touched.size) {
    execFileSync("git", ["commit", "--quiet", "-m", `specs: add comments to ${slug}`, "--", ...touched], { cwd: dir, stdio: ["ignore", "ignore", "pipe"] })
  }
  for (const file of files) rmSync(path.join(queue, file))
  return comments
}

/** loop.sh gives an issue's "## Comments" section to the issues that depend on it. */
function append(file: string, text: string) {
  let source = readFileSync(file, "utf8").trimEnd()
  if (!/^## Comments\s*$/m.test(source)) source += "\n\n## Comments\n"
  const day = new Date().toISOString().slice(0, 10)
  writeFileSync(file, `${source}\n- ${day} (human): ${text.trim().replace(/\n/g, "\n  ")}\n`)
}
