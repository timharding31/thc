import type { Issue } from "./types.ts"

/** The parts of a spec.json that the runner reads. loop.sh owns the format. */
export interface SpecFile {
  title?: string
  issues?: {
    id: string
    title: string
    status: string
    body?: string
    blocked_by?: string[]
    attempts?: { reason: string; detail?: string }[]
  }[]
  ledger?: { id: string; outcome: string }[]
}

export function readIssues(spec: SpecFile): Issue[] {
  const issues = spec.issues ?? []
  const done = new Set(issues.filter(i => i.status === "done").map(i => i.id))
  return issues.map(i => ({
    id: i.id,
    title: i.title,
    state: i.status === "done" ? "done" : i.blocked_by?.some(b => !done.has(b)) ? "blocked" : i.status === "claimed" ? "claimed" : "ready",
    outcome: spec.ledger?.findLast(l => l.id === i.id)?.outcome ?? null,
    attempts: (i.attempts ?? []).map(a => ({ reason: a.reason, detail: a.detail ?? "" })),
  }))
}

/** The spend that loop.sh last printed. Its agent's own lines start with " │ " and can hold any text. */
export function readCost(log: string): number {
  const own = log.split("\n").filter(line => !line.startsWith(" │ ")).join("\n")
  return Number([...own.matchAll(/\$(\d+(?:\.\d+)?)(?=\/\d| spent| of the )/g)].at(-1)?.[1] ?? 0)
}

/** What loop.sh printed after its last "✖", which says why it gave up. */
export function readFailure(log: string): string | null {
  const at = log.lastIndexOf("\n✖  ")
  if (at < 0) return null
  return log.slice(at + 4).split("\n").map(l => l.trim()).filter(Boolean).join("\n").slice(0, 1500)
}

/** The last lines of what the agent did. */
export const readActivity = (log: string, count = 8) =>
  log.split("\n").filter(line => /^ [│◆✔✖⚠⋯] /.test(line)).slice(-count).map(line => line.replace(/^ │ /, "").trim())
