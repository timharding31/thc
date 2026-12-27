/** What the runner answers over its socket. THC's API passes these on to the web app. */

/** "question" means that Claude needs a decision before it can write the issues. */
export type Outcome = "finished" | "stopped" | "cost_cap" | "stuck" | "interrupted" | "question"

export interface Issue {
  id: string
  title: string
  state: "done" | "claimed" | "ready" | "blocked"
  /** What the loop recorded when it finished the issue. */
  outcome: string | null
  attempts: { reason: string; detail: string }[]
}

/** A job in progress, or the last one of its kind and repo. */
export interface Run {
  id: string
  /** "run" builds a spec. "issues" has Claude write the issues of a spec, or rewrite one of them. */
  kind: "run" | "issues"
  /** The issue to rewrite. */
  issueId?: string
  repo: string
  slug: string
  title: string
  startedAt: number
  endedAt: number | null
  stopping: boolean
  outcome: Outcome | null
  /** Why the run ended, unless it finished or was stopped. */
  reason: string | null
  /** What Claude wrote before its question. Markdown. */
  explanation?: string
  /** Dollars, as estimated by the Claude CLI. */
  cost: number
  maxCost: number
  prUrl: string | null
  issues: Issue[]
  /** The last lines of the log. Written by an agent, so never render them as HTML. */
  activity: string[]
}

/** A spec to build, on a branch named after it, or one that still needs issues. */
export interface SpecRef {
  repo: string
  slug: string
  title: string
  /** The commit that was read. A start names it, and fails if the branch has moved since. */
  sha: string
  updatedAt: number
  done: number
  total: number
  /** Titles of the unmerged specs that must merge before this one starts. */
  waitsFor: string[]
}

/** A spec whose work is on main. */
export interface MergedSpec {
  slug: string
  title: string
  /** Titles of the wrap-up issues that were never marked done. */
  open: string[]
}

export interface SpecList {
  specs: SpecRef[]
  /** Specs without issues, on main or on a branch of their own name. */
  unplanned: SpecRef[]
  /** Specs to archive. `prUrl` is the open pull request that archives some of them. */
  merged: { repo: string; prUrl: string | null; specs: MergedSpec[] }[]
  defaultCost: number
  /** The suggested cap for writing issues. */
  issuesCost: number
  maxCost: number
}
