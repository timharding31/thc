import { execFile, spawn } from "node:child_process"
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { promisify } from "node:util"
import { enqueue, flushComments, pending } from "./comments.ts"
import { readActivity, readCost, readFailure, readIssues, type SpecFile } from "./spec.ts"
import type { Issue, Outcome, Run, SpecList, SpecRef } from "./types.ts"

const exec = promisify(execFile)

export interface RunnerConfig {
  /** Holds the checkouts, logs, waiting comments and the record of the last run. */
  home: string
  loop: string
  /** What loop.sh runs in place of `claude`. It splits this at spaces. */
  claude: string
  defaultCost: number
  maxCost: number
  /** The approved repos, each with the command that prepares a fresh checkout. */
  repos: Record<string, { setup: string }>
  remote: (repo: string) => string
}

export class Refused extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

type Saved = Omit<Run, "issues" | "activity" | "cost">
/** loop.sh gives up on an issue after this many failures. */
const ATTEMPTS = 3
const SLUG = /^[a-zA-Z0-9][\w.-]{0,99}$/

export function createRunner(config: RunnerConfig) {
  const file = path.join(config.home, "run.json")
  const queue = path.join(config.home, "comments")
  for (const dir of [queue, path.join(config.home, "logs"), path.join(config.home, "repos")]) mkdirSync(dir, { recursive: true })

  let run: Saved | null = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Saved) : null
  let starting = false
  let child: number | null = null
  /** Shown when loop.sh is halfway through writing spec.json. */
  let lastIssues: Issue[] = []

  const dirOf = (repo: string) => path.join(config.home, "repos", repo.replace("/", "--"))
  const logOf = (r: Saved) => path.join(config.home, "logs", `${r.id}.log`)
  const readLog = (r: Saved) => (existsSync(logOf(r)) ? readFileSync(logOf(r), "utf8") : "")
  const placeOf = (r: Saved) => ({ dir: dirOf(r.repo), slug: r.slug, queue })

  async function git(repo: string, ...args: string[]): Promise<string> {
    const { stdout } = await exec("git", args, { cwd: dirOf(repo), maxBuffer: 32 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } })
    return stdout.trim()
  }

  function save(next: Saved) {
    run = next
    writeFileSync(`${file}.tmp`, JSON.stringify(next))
    renameSync(`${file}.tmp`, file)
  }

  function issuesOf(r: Saved): Issue[] {
    try {
      lastIssues = readIssues(JSON.parse(readFileSync(path.join(dirOf(r.repo), "specs", r.slug, "spec.json"), "utf8")) as SpecFile)
    } catch (err) {
      console.error("spec.json not readable", (err as Error).message)
    }
    return lastIssues
  }

  function current(): Run | null {
    if (!run) return null
    const log = readLog(run)
    return { ...run, cost: readCost(log), issues: issuesOf(run), activity: run.endedAt ? [] : readActivity(log) }
  }

  /** Two fetches at once would fail on git's locks, so callers share one. */
  const fetches = new Map<string, Promise<unknown>>()
  function fetch(repo: string): Promise<unknown> {
    const running = fetches.get(repo)
    if (running) return running
    const next = (
      existsSync(dirOf(repo)) ? git(repo, "fetch", "--quiet", "--prune", "origin") : exec("git", ["clone", "--quiet", config.remote(repo), dirOf(repo)])
    ).finally(() => fetches.delete(repo))
    fetches.set(repo, next)
    return next
  }

  const readSpec = async (repo: string, slug: string, sha: string) => JSON.parse(await git(repo, "show", `${sha}:specs/${slug}/spec.json`)) as SpecFile

  async function specsOf(repo: string): Promise<SpecRef[]> {
    const list = (...args: string[]) => git(repo, "for-each-ref", ...args, "refs/remotes/origin")
    const [refs, merged] = await Promise.all([
      list("--format=%(refname:lstrip=3) %(objectname) %(committerdate:unix)"),
      list("--merged=origin/HEAD", "--format=%(refname:lstrip=3)").then(names => new Set(names.split("\n"))),
    ])
    const openIn = (spec: SpecFile | null) => spec?.issues?.some(i => i.status !== "done") ?? false
    const found = await Promise.all(
      refs.split("\n").map(async line => {
        const [slug, sha, updatedAt] = line.split(" ")
        // Most branches hold no spec of their own name.
        const spec = SLUG.test(slug) ? await readSpec(repo, slug, sha).catch(() => null) : null
        if (!openIn(spec)) return null
        // A merged branch is either fresh from main, or left over from a finished spec that main has since archived.
        if (merged.has(slug) && !openIn(await readSpec(repo, slug, "origin/HEAD").catch(() => null))) return null
        const issues = readIssues(spec!)
        const done = issues.filter(i => i.state === "done").length
        return { repo, slug, title: spec?.title ?? slug, sha, updatedAt: Number(updatedAt), done, total: issues.length }
      }),
    )
    return found.filter(s => s !== null)
  }

  async function specs(): Promise<SpecList> {
    // The checkout belongs to the run while there is one, so the list then shows the last fetch.
    const busy = starting || (run && !run.endedAt)
    const lists = await Promise.all(
      Object.keys(config.repos).map(async repo => {
        if (!busy) await fetch(repo)
        return specsOf(repo)
      }),
    )
    return { specs: lists.flat().sort((a, b) => b.updatedAt - a.updatedAt), defaultCost: config.defaultCost, maxCost: config.maxCost }
  }

  /** Runs a command in its own process group, with its output in the run's log. */
  async function inLog(r: Saved, command: string, args: string[], env: NodeJS.ProcessEnv = {}): Promise<number | null> {
    const out = openSync(logOf(r), "a")
    const started = spawn(command, args, { cwd: dirOf(r.repo), detached: true, stdio: ["ignore", out, out], env: { ...process.env, ...env } })
    closeSync(out)
    child = started.pid ?? null
    try {
      return await new Promise((resolve, reject) => started.once("error", reject).once("exit", resolve))
    } finally {
      child = null
    }
  }

  /** Puts the checkout on the branch. Resuming a spec keeps what its last run left uncommitted. */
  async function checkout(repo: string, slug: string, sha: string) {
    rmSync(path.join(dirOf(repo), ".git/index.lock"), { force: true })
    const branch = await git(repo, "rev-parse", "--abbrev-ref", "HEAD")
    if (branch === slug && (await git(repo, "rev-parse", "HEAD")) === sha) return
    if (await git(repo, "status", "--porcelain")) await git(repo, "stash", "push", "--quiet", "--include-untracked", "-m", `runner: left on ${branch}`)
    // Commits that never reached GitHub stay on a branch of their own.
    const unpushed = await git(repo, "rev-list", "--count", `refs/heads/${slug}`, `^${sha}`).catch(() => "0")
    if (unpushed !== "0") await git(repo, "branch", `backup/${slug}-${Date.now()}`, `refs/heads/${slug}`)
    await git(repo, "checkout", "--quiet", "--no-track", "-B", slug, sha)
  }

  async function start(repo: string, slug: string, sha: string, maxCost: number): Promise<void> {
    if (!Object.hasOwn(config.repos, repo)) throw new Refused(403, "This repo is not approved for runs")
    if (!SLUG.test(slug)) throw new Refused(400, "Invalid spec name")
    if (!(maxCost > 0 && maxCost <= config.maxCost)) throw new Refused(400, `The spending cap can be up to $${config.maxCost}`)
    if (starting || (run && !run.endedAt)) throw new Refused(409, "Another run is in progress")
    starting = true
    try {
      await fetch(repo)
      const tip = await git(repo, "rev-parse", "--verify", `refs/remotes/origin/${slug}`).catch(() => null)
      if (!tip) throw new Refused(404, "No such branch")
      if (tip !== sha) throw new Refused(409, "The branch has changed. Check the spec again before you start it.")
      const spec = await readSpec(repo, slug, sha).catch(() => null)
      const open = spec?.issues?.filter(i => i.status !== "done") ?? []
      if (!open.length) throw new Refused(409, "This spec has no open issues")
      await checkout(repo, slug, sha)
      // Comments that could not be written belong to the last run's spec.
      if (run?.repo !== repo || run.slug !== slug) for (const old of pending(queue)) rmSync(path.join(queue, old))
      const startedAt = Date.now() / 1000
      const next: Saved = {
        id: String(Date.now()), repo, slug, title: spec?.title ?? slug, startedAt, endedAt: null, stopping: false, outcome: null, reason: null, maxCost, prUrl: null,
      }
      save(next)
      // loop.sh counts failures from earlier runs too, so each start allows a few more.
      const limit = ATTEMPTS + Math.max(...open.map(i => i.attempts?.length ?? 0))
      work(next, limit).catch(err => console.error("run failed", err))
    } finally {
      starting = false
    }
  }

  async function work(r: Saved, attemptLimit: number) {
    let outcome: Outcome = "stuck"
    let reason: string | null = null
    try {
      const setup = await inLog(r, "bash", ["-c", config.repos[r.repo].setup])
      if (setup !== 0) reason = `Setup failed:\n${readLog(r).trim().split("\n").slice(-10).join("\n")}`
      else if (!run!.stopping) {
        const code = await inLog(r, "bash", [config.loop, `specs/${r.slug}`], {
          MAX_COST: String(r.maxCost),
          ISSUE_ATTEMPT_LIMIT: String(attemptLimit),
          CLAUDE_CMD: config.claude,
          NO_COLOR: "1",
          RUNNER_DIR: dirOf(r.repo),
          RUNNER_SLUG: r.slug,
          RUNNER_QUEUE: queue,
        })
        const open = issuesOf(r).filter(i => i.state !== "done").length
        if (!open) outcome = "finished"
        // loop.sh also exits 0 when it reaches the cost ceiling.
        else if (code === 0) [outcome, reason] = ["cost_cap", `Reached the $${r.maxCost} cap with ${open} open`]
        else reason = readFailure(readLog(r)) ?? `The loop exited with code ${code}`
      }
    } catch (err) {
      reason = (err as Error).message
    }
    if (run!.stopping && outcome !== "finished") [outcome, reason] = ["stopped", null]
    await finish(outcome, reason)
  }

  /** Commits and pushes the spec's final state: loop.sh leaves its last write uncommitted. */
  async function settle(r: Saved) {
    const dir = `specs/${r.slug}`
    do {
      flushComments(placeOf(r))
      if (await git(r.repo, "status", "--porcelain", "--", dir)) {
        await git(r.repo, "add", "--", dir)
        await git(r.repo, "commit", "--quiet", "-m", `specs: record the run of ${r.slug}`, "--", dir)
      }
      await git(r.repo, "push", "--quiet", "origin", `HEAD:refs/heads/${r.slug}`)
    } while (pending(queue).length)
  }

  async function finish(outcome: Outcome, reason: string | null) {
    const r = run!
    const prUrl = await exec("gh", ["pr", "list", "--repo", r.repo, "--head", r.slug, "--state", "all", "--limit", "1", "--json", "url", "--jq", ".[0].url // empty"]).then(
      ({ stdout }) => stdout.trim() || null,
      err => (console.error("pull request lookup failed", (err as Error).message), null),
    )
    rmSync(path.join(dirOf(r.repo), ".git/index.lock"), { force: true })
    try {
      await settle(r)
    } catch (err) {
      reason = [reason, `The final state was not pushed: ${(err as Error).message}`].filter(Boolean).join("\n")
    }
    // Nothing may wait between the end of settle() and this, or a comment that arrives meanwhile stays in the queue.
    save({ ...r, endedAt: Date.now() / 1000, stopping: false, outcome, reason, prUrl })
  }

  function stop(id: string) {
    if (!run || run.endedAt || run.id !== id) throw new Refused(409, "This run has already ended")
    save({ ...run, stopping: true })
    const pid = child
    if (!pid) return
    const signal = (name: NodeJS.Signals) => {
      try {
        process.kill(-pid, name)
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "ESRCH") throw err
      }
    }
    signal("SIGTERM")
    setTimeout(() => child === pid && signal("SIGKILL"), 10_000).unref()
  }

  async function comment(id: string, issueId: string, text: string) {
    if (!run || run.id !== id) throw new Refused(409, "Another run has started since")
    const spec = JSON.parse(readFileSync(path.join(dirOf(run.repo), "specs", run.slug, "spec.json"), "utf8")) as SpecFile
    if (!spec.issues?.find(i => i.id === issueId)?.body) throw new Refused(404, "No such issue")
    if (starting) throw new Refused(409, "The runner is busy. Try again in a moment.")
    enqueue(queue, { issueId, text })
    if (!run.endedAt) return
    starting = true
    try {
      await settle(run)
    } finally {
      starting = false
    }
  }

  return {
    current,
    specs,
    start,
    stop,
    comment,
    /** Records a run that a restart cut short. Call it before accepting requests. */
    async recover() {
      if (run && !run.endedAt) await finish(run.stopping ? "stopped" : "interrupted", run.stopping ? null : "The lab server or the runner restarted")
    },
  }
}

export type Runner = ReturnType<typeof createRunner>
