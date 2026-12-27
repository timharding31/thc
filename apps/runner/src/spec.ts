import type { Issue } from "./types.ts"

/** The parts of a spec.json that the runner reads. loop.sh owns the format. */
export interface SpecFile {
  title?: string
  /** The specs that must merge before this one starts. */
  after?: string[]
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

/** The last steps of a build. archive.mjs has the same list. */
export const WRAP_UP = new Set(["correctness-review", "quality-review", "prune-tests", "deslop", "react-doctor", "ship-pr", "ship-mr"])

export const openIssues = (spec: SpecFile | null | undefined) => spec?.issues?.filter(i => i.status !== "done") ?? []

/** Whether main's copy of a spec shows that its work has merged. The last issue opens the pull request, so main can lack its result. */
export const isLanded = (spec: SpecFile) => Boolean(spec.issues?.some(i => i.status === "done")) && openIssues(spec).every(i => WRAP_UP.has(i.id))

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

/** What `claude --output-format stream-json` has printed so far. */
export function readStream(log: string, count = 8) {
  let cost = 0
  let result: { text: string; subtype: string; failed: boolean } | null = null
  const activity: string[] = []
  for (const line of log.split("\n")) {
    if (!line.startsWith("{")) continue
    let event: StreamEvent
    try {
      event = JSON.parse(line) as StreamEvent
    } catch {
      // Claude is halfway through writing this line.
      continue
    }
    if (event.type === "result") {
      cost = event.total_cost_usd ?? 0
      result = { text: event.result ?? "", subtype: event.subtype ?? "", failed: event.is_error ?? false }
    }
    if (event.type !== "assistant") continue
    for (const part of event.message?.content ?? []) {
      if (part.type === "text" && part.text) activity.push(part.text)
      if (part.type === "tool_use") activity.push([part.name, part.input?.description ?? part.input?.file_path ?? part.input?.pattern ?? part.input?.command].filter(Boolean).join("  "))
    }
  }
  return { cost, result, activity: activity.slice(-count).map(a => a.replace(/\s+/g, " ").slice(0, 200)) }
}

interface StreamEvent {
  type: string
  subtype?: string
  result?: string
  is_error?: boolean
  total_cost_usd?: number
  message?: { content?: { type: string; text?: string; name?: string; input?: Record<string, string | undefined> }[] }
}
