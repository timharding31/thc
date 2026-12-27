/** What the runner answers over its socket. THC's API passes these on to the web app. */

export type Outcome = "finished" | "stopped" | "cost_cap" | "stuck" | "interrupted"

export interface Issue {
  id: string
  title: string
  state: "done" | "claimed" | "ready" | "blocked"
  /** What the loop recorded when it finished the issue. */
  outcome: string | null
  attempts: { reason: string; detail: string }[]
}

/** The run in progress, or the last one. */
export interface Run {
  id: string
  repo: string
  slug: string
  title: string
  startedAt: number
  endedAt: number | null
  stopping: boolean
  outcome: Outcome | null
  /** Why the run ended, unless it finished or was stopped. */
  reason: string | null
  /** Dollars, as estimated by the Claude CLI. */
  cost: number
  maxCost: number
  prUrl: string | null
  issues: Issue[]
  /** The last lines of the log. Written by an agent, so never render them as HTML. */
  activity: string[]
}

/** A spec with open issues, on a branch named after it. */
export interface SpecRef {
  repo: string
  slug: string
  title: string
  /** The commit that was read. A start names it, and fails if the branch has moved since. */
  sha: string
  updatedAt: number
  done: number
  total: number
}

export interface SpecList {
  specs: SpecRef[]
  defaultCost: number
  maxCost: number
}
