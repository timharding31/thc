import { execFile, spawn } from "node:child_process"
import { cpSync, existsSync, mkdirSync, openSync, closeSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { promisify } from "node:util"
import { enqueue, flushComments, pending } from "./comments.ts"
import { isLanded, openIssues, readActivity, readCost, readFailure, readIssues, readStream, type SpecFile, WRAP_UP } from "./spec.ts"
import type { Issue, MergedSpec, Outcome, Run, SpecList, SpecRef } from "./types.ts"

const exec = promisify(execFile)

export interface RunnerConfig {
  /** Holds the checkouts, logs, waiting comments and the record of each slot's last run. */
  home: string
  loop: string
  /** The script of the archive-specs skill. */
  archive: string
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

type Saved = Omit<Run, "issues" | "activity" | "cost"> & { dismissed?: boolean }
/** loop.sh gives up on an issue after this many failures. */
const ATTEMPTS = 3
/** Dollars. Writing issues reads a lot of code but builds nothing. */
const ISSUES_COST = 20
/** The slot that writes issues. The others are named after their repo, which always has "--" in it. */
const ISSUES = "issues"
/** The branches of the pull requests that archive specs start with this. */
const ARCHIVE = "archive-specs-"
const SLUG = /^[a-zA-Z0-9][\w.-]{0,99}$/

const nameOf = (repo: string) => repo.replace("/", "--")
const recordOf = (config: RunnerConfig, slot: string) => path.join(config.home, "runs", `${slot}.json`)

function refuseWaiting({ waitsFor }: SpecRef) {
  if (waitsFor.length) throw new Refused(409, `Blocked by ${waitsFor.join(", ")}`)
}

/** Does one job at a time, and remembers the last one. Its checkouts belong to it alone. */
function createSlot(config: RunnerConfig, name: string, checkouts: string) {
  const file = recordOf(config, name)
  const queue = path.join(config.home, "comments", name)
  for (const dir of [queue, path.join(config.home, "logs"), path.join(config.home, checkouts)]) mkdirSync(dir, { recursive: true })

  // Records from before the runner could write issues have no kind.
  let run: Saved | null = existsSync(file) ? { kind: "run", ...(JSON.parse(readFileSync(file, "utf8")) as Omit<Saved, "kind">) } : null
  let starting = false
  let child: number | null = null
  /** Shown when loop.sh is halfway through writing spec.json. */
  let lastIssues: Issue[] = []

  const dirOf = (repo: string) => path.join(config.home, checkouts, nameOf(repo))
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

  function current(): (Run & { dismissed?: boolean }) | null {
    if (!run) return null
    const log = readLog(run)
    if (run.kind === "issues") {
      const { cost, activity } = readStream(log)
      // Until the issues are checked, the file can hold half of them.
      return { ...run, cost, issues: run.outcome === "finished" ? issuesOf(run) : [], activity: run.endedAt ? [] : activity }
    }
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

  async function specsOf(repo: string): Promise<{ ready: SpecRef[]; unplanned: SpecRef[]; merged: MergedSpec[]; closed: Set<string> }> {
    const list = (...args: string[]) => git(repo, "for-each-ref", ...args, "refs/remotes/origin")
    const [refs, mergedRefs, head] = await Promise.all([
      list("--format=%(refname:lstrip=3) %(objectname) %(committerdate:unix)"),
      list("--merged=origin/HEAD", "--format=%(refname:lstrip=3)").then(names => new Set(names.split("\n"))),
      git(repo, "log", "-1", "--format=%H %ct", "origin/HEAD"),
    ])
    const [mainSha, mainUpdatedAt] = head.split(" ")
    const namesIn = async (dir: string) => (await git(repo, "ls-tree", "--name-only", `${mainSha}:${dir}`).catch(() => "")).split("\n").filter(name => SLUG.test(name))
    const readAll = async (at: { slug: string; sha: string; updatedAt: number }[]) =>
      // Most branches hold no spec of their own name.
      (await Promise.all(at.map(async ref => ({ ...ref, spec: SLUG.test(ref.slug) ? await readSpec(repo, ref.slug, ref.sha).catch(() => null) : null }))))
        .flatMap(({ spec, ...ref }) => (spec ? [{ ...ref, spec }] : []))
    const [archived, onMain, onBranches] = await Promise.all([
      namesIn("specs/archive"),
      namesIn("specs").then(names => readAll(names.map(slug => ({ slug, sha: mainSha, updatedAt: Number(mainUpdatedAt) })))),
      readAll(refs.split("\n").map(line => line.split(" ")).map(([slug, sha, updatedAt]) => ({ slug, sha, updatedAt: Number(updatedAt) }))),
    ])
    const main = new Map(onMain.map(s => [s.slug, s.spec]))
    const landed = new Set(onMain.filter(s => isLanded(s.spec)).map(s => s.slug))

    const ready = onBranches.filter(({ slug, spec }) => {
      if (!openIssues(spec).length) return false
      if (landed.has(slug) && openIssues(spec).every(i => WRAP_UP.has(i.id))) return false
      // A merged branch is either fresh from main, or left over from a finished spec that main has since archived.
      return !mergedRefs.has(slug) || openIssues(main.get(slug)).length > 0
    })
    // A spec on main is taken when a branch of its name has issues, or has commits that main lacks.
    const taken = new Set([...ready.map(s => s.slug), ...refs.split("\n").map(line => line.split(" ")[0]).filter(name => !mergedRefs.has(name))])
    const unplanned = [...onBranches.filter(s => !mergedRefs.has(s.slug)), ...onMain.filter(s => !taken.has(s.slug))].filter(s => !s.spec.issues?.length)

    const closed = new Set([...archived, ...landed])
    for (const { slug } of ready) closed.delete(slug)
    const known = new Map([...onMain, ...onBranches].map(s => [s.slug, s.spec]))
    /** Every unmerged spec that must merge first, so a spec always waits for more than the ones before it. */
    const waitsFor = (slug: string) => {
      const found = new Set<string>()
      const visit = (name: string) => {
        for (const before of known.get(name)?.after ?? []) {
          if (closed.has(before) || before === slug || found.has(before)) continue
          found.add(before)
          visit(before)
        }
      }
      visit(slug)
      return [...found].map(name => known.get(name)?.title ?? name)
    }
    const toRef = ({ slug, sha, updatedAt, spec }: (typeof onMain)[number]): SpecRef => {
      const total = spec.issues?.length ?? 0
      return { repo, slug, title: spec.title ?? slug, sha, updatedAt, done: total - openIssues(spec).length, total, waitsFor: waitsFor(slug) }
    }
    return {
      ready: ready.map(toRef),
      unplanned: unplanned.map(toRef).sort((a, b) => a.title.localeCompare(b.title)),
      merged: onMain.filter(s => closed.has(s.slug)).map(({ slug, spec }) => ({ slug, title: spec.title ?? slug, open: openIssues(spec).map(i => i.title) })),
      closed,
    }
  }

  /** The specs of each repo that are merged or archived, as last listed. */
  const closedSpecs = new Map<string, Set<string>>()

  const archivePr = async (repo: string) => {
    const { stdout } = await exec("gh", ["pr", "list", "--repo", repo, "--state", "open", "--limit", "200", "--json", "url,headRefName"])
    return (JSON.parse(stdout) as { url: string; headRefName: string }[]).find(pr => pr.headRefName.startsWith(ARCHIVE))?.url ?? null
  }

  async function specs(): Promise<SpecList> {
    const lists = await Promise.all(
      Object.keys(config.repos).map(async repo => {
        await fetch(repo)
        const found = await specsOf(repo)
        closedSpecs.set(repo, found.closed)
        const prUrl = found.merged.length ? await archivePr(repo).catch(err => (console.error("pull request lookup failed", (err as Error).message), null)) : null
        return { ...found, repo, prUrl }
      }),
    )
    return {
      specs: lists.flatMap(l => l.ready).sort((a, b) => b.updatedAt - a.updatedAt),
      unplanned: lists.flatMap(l => l.unplanned),
      merged: lists.filter(l => l.merged.length).map(({ repo, prUrl, merged }) => ({ repo, prUrl, specs: merged })),
      defaultCost: config.defaultCost,
      issuesCost: Math.min(ISSUES_COST, config.maxCost),
      maxCost: config.maxCost,
    }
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

  /** Puts the checkout on the branch. `resume` keeps what the spec's last run left uncommitted. */
  async function checkout(repo: string, slug: string, sha: string, resume: boolean) {
    rmSync(path.join(dirOf(repo), ".git/index.lock"), { force: true })
    const branch = await git(repo, "rev-parse", "--abbrev-ref", "HEAD")
    if (resume && branch === slug && (await git(repo, "rev-parse", "HEAD")) === sha) return
    if (await git(repo, "status", "--porcelain")) await git(repo, "stash", "push", "--quiet", "--include-untracked", "-m", `runner: left on ${branch}`)
    // Commits that never reached GitHub stay on a branch of their own.
    const unpushed = await git(repo, "rev-list", "--count", `refs/heads/${slug}`, `^${sha}`).catch(() => "0")
    if (unpushed !== "0") await git(repo, "branch", `backup/${slug}-${Date.now()}`, `refs/heads/${slug}`)
    await git(repo, "checkout", "--quiet", "--no-track", "-B", slug, sha)
  }

  type Result = [outcome: Outcome, reason: string | null, explanation?: string]

  /** Checks what every job needs, then starts it. `prepare` returns the spec's title and the work to do once the repo is set up. */
  async function begin(kind: Run["kind"], repo: string, slug: string, maxCost: number, prepare: () => Promise<{ title: string; job: (r: Saved) => Promise<Result> }>, issueId?: string) {
    if (!Object.hasOwn(config.repos, repo)) throw new Refused(403, "This repo is not approved for runs")
    if (!SLUG.test(slug)) throw new Refused(400, "Invalid spec name")
    if (!(maxCost > 0 && maxCost <= config.maxCost)) throw new Refused(400, `The spending cap can be up to $${config.maxCost}`)
    if (starting || (run && !run.endedAt)) throw new Refused(409, name === ISSUES ? "Issues are being written for another spec" : "A build of this repo is in progress")
    starting = true
    try {
      await fetch(repo)
      const { title, job } = await prepare()
      // Comments that could not be written belong to the last run's spec.
      if (run?.repo !== repo || run.slug !== slug) for (const old of pending(queue)) rmSync(path.join(queue, old))
      const next: Saved = {
        id: `${Date.now()}-${name}`, kind, issueId, repo, slug, title, startedAt: Date.now() / 1000, endedAt: null, stopping: false, outcome: null, reason: null, maxCost, prUrl: null,
      }
      save(next)
      work(next, job).catch(err => console.error("run failed", err))
    } finally {
      starting = false
    }
  }

  async function work(r: Saved, job: (r: Saved) => Promise<Result>) {
    let result: Result
    try {
      const setup = await inLog(r, "bash", ["-c", config.repos[r.repo].setup])
      if (setup !== 0) result = ["stuck", `Setup failed:\n${readLog(r).trim().split("\n").slice(-10).join("\n")}`]
      else result = run!.stopping ? ["stopped", null] : await job(r)
    } catch (err) {
      result = ["stuck", (err as Error).message]
    }
    if (run!.stopping && result[0] !== "finished") result = ["stopped", null]
    await finish(...result)
  }

  /** Runs loop.sh on a spec that has issues. */
  const start = (repo: string, slug: string, sha: string, maxCost: number) =>
    begin("run", repo, slug, maxCost, async () => {
      const tip = await git(repo, "rev-parse", "--verify", `refs/remotes/origin/${slug}`).catch(() => null)
      if (!tip) throw new Refused(404, "No such branch")
      if (tip !== sha) throw new Refused(409, "The branch has changed. Check the spec again before you start it.")
      const spec = await readSpec(repo, slug, sha).catch(() => null)
      const open = openIssues(spec)
      if (!open.length) throw new Refused(409, "This spec has no open issues")
      const listed = (await specsOf(repo)).ready.find(s => s.slug === slug)
      if (!listed) throw new Refused(409, "This spec is already merged")
      refuseWaiting(listed)
      await checkout(repo, slug, sha, true)
      // loop.sh counts failures from earlier runs too, so each start allows a few more.
      const limit = ATTEMPTS + Math.max(...open.map(i => i.attempts?.length ?? 0))
      return { title: spec?.title ?? slug, job: r => runLoop(r, limit) }
    })

  async function runLoop(r: Saved, attemptLimit: number): Promise<Result> {
    const code = await inLog(r, "bash", [config.loop, `specs/${r.slug}`], {
      MAX_COST: String(r.maxCost),
      ISSUE_ATTEMPT_LIMIT: String(attemptLimit),
      // For issues that name no model of their own.
      CLAUDE_MODEL: "sonnet",
      CLAUDE_CMD: config.claude,
      NO_COLOR: "1",
      RUNNER_DIR: dirOf(r.repo),
      RUNNER_SLUG: r.slug,
      RUNNER_QUEUE: queue,
    })
    const open = issuesOf(r).filter(i => i.state !== "done").length
    if (!open) return ["finished", null]
    // loop.sh also exits 0 when it reaches the cost ceiling.
    if (code === 0) return ["cost_cap", `Reached the $${r.maxCost} cap with ${open} ${open === 1 ? "issue" : "issues"} open`]
    return ["stuck", readFailure(readLog(r)) ?? `loop.sh exited with code ${code}`]
  }

  /** Has Claude write the issues of a spec, or rewrite the one that `issueId` names, and pushes them to the spec's branch. */
  const writeIssues = (repo: string, slug: string, sha: string, maxCost: number, note: string, issueId?: string) =>
    begin("issues", repo, slug, maxCost, async () => {
      const { ready, unplanned } = await specsOf(repo)
      const spec = (issueId ? ready : unplanned).find(s => s.slug === slug)
      if (!spec) throw new Refused(409, issueId ? "This spec has no open issues" : "This spec already has issues, or is gone")
      if (spec.sha !== sha) throw new Refused(409, "The spec's branch has changed. Check the spec again.")
      refuseWaiting(spec)
      const before = await readSpec(repo, slug, sha)
      if (issueId && !openIssues(before).some(i => i.id === issueId)) throw new Refused(409, "This issue is done, or is gone")
      const last = run?.kind === "issues" && run.repo === repo && run.slug === slug && run.issueId === issueId ? run : null
      const asked = last && [last.explanation, last.reason].filter(Boolean).join("\n\n")
      await checkout(repo, slug, sha, false)
      const logs = path.join("specs", slug, "attempts")
      const built = path.join(config.home, "repos", nameOf(repo), logs)
      // git ignores these logs, so only the checkout that built the spec has them.
      if (issueId && existsSync(built)) cpSync(built, path.join(dirOf(repo), logs), { recursive: true })
      return { title: spec.title, job: r => runToIssues(r, sha, note, asked, before) }
    }, issueId)

  async function runToIssues(r: Saved, sha: string, note: string, asked: string | null, before: SpecFile): Promise<Result> {
    const dir = `specs/${r.slug}`
    const prompt = [
      `/to-issues ${dir}${r.issueId ? ` --replan ${r.issueId}` : ""}`,
      `This session is unattended, so nobody can answer a question. Change only files under ${dir}. Do not commit, push or start the loop. Another build may be using this machine, so do not run test suites, start servers or touch the database. The build will run on the branch ${r.slug}, which is checked out. If the repo has a formatter, run it on the files you write.`,
      `If the spec leaves open a decision that only the user can make and that would change the issues, change no files. Explain the options and which one you recommend. End your reply with a line that starts with "QUESTION:" and asks for the decision.`,
      note && (asked ? `The last attempt ended with:\n${asked}\n\nThe user answered:\n${note}` : `A note from the user:\n${note}`),
    ].filter(Boolean).join("\n\n")
    const code = await inLog(r, "claude", [
      "--model", "opus", "--permission-mode", "auto", "--max-budget-usd", String(r.maxCost), "--output-format", "stream-json", "--verbose", "-p", prompt,
    ])
    const { result } = readStream(readLog(r))
    if (result?.subtype === "error_max_budget_usd") return ["cost_cap", `Reached the $${r.maxCost} cap before the issues were written`]
    if (code !== 0 || !result || result.failed) return ["stuck", result?.text || `Claude exited with code ${code}`]
    const question = /^\W*QUESTION:\W*([^]+)/m.exec(result.text)
    if (question) return ["question", question[1].trim(), result.text.slice(0, question.index).trim()]
    const changed = (await git(r.repo, "status", "--porcelain", "--untracked-files=all", "--", ".", `:!${dir}`)).split("\n").filter(Boolean)
    if (changed.length || (await git(r.repo, "rev-parse", "HEAD")) !== sha) return ["stuck", `Claude changed more than the spec, so nothing was pushed.\n${changed.slice(0, 10).join("\n")}`.trim()]
    if ((await inLog(r, "bash", [config.loop, dir, "--check"], { NO_COLOR: "1" })) !== 0) return ["stuck", readFailure(readLog(r)) ?? "loop.sh does not accept the issues"]
    if (!(await git(r.repo, "status", "--porcelain", "--", dir))) return ["stuck", result.text]
    const after = JSON.parse(readFileSync(path.join(dirOf(r.repo), dir, "spec.json"), "utf8")) as SpecFile
    const lost = before.issues?.filter(i => i.status === "done" && after.issues?.find(a => a.id === i.id)?.status !== "done") ?? []
    if (lost.length) return ["stuck", `Claude changed finished issues, so nothing was pushed.\n${lost.map(i => i.title).join("\n")}`]
    if (run!.stopping) return ["stopped", null]
    await git(r.repo, "add", "--", dir)
    await git(r.repo, "commit", "--quiet", "-m", r.issueId ? `specs: rewrite ${r.issueId} of ${r.slug}` : `specs: write the issues of ${r.slug}`)
    await git(r.repo, "push", "--quiet", "origin", `HEAD:refs/heads/${r.slug}`)
    return ["finished", null]
  }

  /** Moves merged specs to specs/archive on a new branch, and returns the pull request. */
  async function archive(repo: string, slugs: string[]): Promise<string> {
    if (!Object.hasOwn(config.repos, repo)) throw new Refused(403, "This repo is not approved for runs")
    if (!slugs.length) throw new Refused(400, "Choose a spec to archive")
    if (starting || (run && !run.endedAt)) throw new Refused(409, "Issues are being written for a spec. Try again when that ends.")
    starting = true
    try {
      await fetch(repo)
      const { merged } = await specsOf(repo)
      const chosen = merged.filter(s => slugs.includes(s.slug))
      if (chosen.length !== new Set(slugs).size) throw new Refused(409, "The list of merged specs has changed. Check it, then try again.")
      if (await archivePr(repo)) throw new Refused(409, "A pull request that archives specs is already open")
      const branch = `${ARCHIVE}${Date.now()}`
      await checkout(repo, branch, await git(repo, "rev-parse", "origin/HEAD"), false)
      const { stdout } = await exec(process.execPath, [config.archive, "move", ...chosen.map(s => s.slug)], { cwd: dirOf(repo) })
      const { otherReferences } = JSON.parse(stdout) as { otherReferences: string[] }
      await git(repo, "add", "--all", "--", "specs")
      await git(repo, "commit", "--quiet", "-m", "specs: archive merged specs")
      await git(repo, "push", "--quiet", "origin", `HEAD:refs/heads/${branch}`)
      const body = [
        "Moves these merged specs to `specs/archive`:",
        chosen.map(s => `- ${s.slug}${s.open.length ? ` (marks as done: ${s.open.join(", ")})` : ""}`).join("\n"),
        otherReferences.length && `These lines still name the old path:\n\n\`\`\`\n${otherReferences.slice(0, 50).map(line => line.slice(0, 200)).join("\n")}\n\`\`\``,
      ].filter(Boolean).join("\n\n")
      const created = await exec("gh", ["pr", "create", "--repo", repo, "--head", branch, "--title", "Archive merged specs", "--body", body])
      return created.stdout.trim()
    } finally {
      starting = false
    }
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

  async function finish(outcome: Outcome, reason: string | null, explanation?: string) {
    const r = run!
    // Issues that were not finished must not reach the branch, where they would look ready to run.
    if (r.kind === "issues") return save({ ...r, endedAt: Date.now() / 1000, stopping: false, outcome, reason, explanation })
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

  /** Takes an ended run off the list. Its spec stays as it is. */
  function dismiss(id: string) {
    if (!run?.endedAt || run.id !== id) throw new Refused(409, "This run is still in progress")
    save({ ...run, dismissed: true })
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
    if (!run || run.id !== id) throw new Refused(409, "A newer run has started")
    if (run.kind === "issues" && run.outcome !== "finished") throw new Refused(409, "The issues are not written yet")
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
    isStarting: () => starting,
    specs,
    start,
    writeIssues,
    archive,
    isClosed: (r: Run) => closedSpecs.get(r.repo)?.has(r.slug) ?? false,
    stop,
    dismiss,
    comment,
    /** Records a run that a restart cut short. */
    async recover() {
      if (run && !run.endedAt) await finish(run.stopping ? "stopped" : "interrupted", run.stopping ? null : "The lab server or the runner restarted")
    },
  }
}

/** Builds one spec per repo at a time, and writes the issues of one spec alongside. */
export function createRunner(config: RunnerConfig) {
  mkdirSync(path.join(config.home, "runs"), { recursive: true })
  // The runner used to do one job at a time, and kept one record.
  const old = path.join(config.home, "run.json")
  if (existsSync(old)) {
    const { kind, repo } = JSON.parse(readFileSync(old, "utf8")) as Saved
    renameSync(old, recordOf(config, kind === "issues" ? ISSUES : nameOf(repo)))
  }

  const builds = new Map(Object.keys(config.repos).map(repo => [repo, createSlot(config, nameOf(repo), "repos")]))
  // This slot also lists the specs: a fetch in its checkouts cannot get in the way of a build.
  const issues = createSlot(config, ISSUES, "issues")
  const slots = [...builds.values(), issues]

  /** The jobs in progress and the last one of each slot, but only the newest of each spec. */
  function runs(): Run[] {
    const all = slots.map(s => s.current()).filter(r => r !== null)
    return all
      .filter(r => !r.dismissed)
      // The last run of a merged spec needs nothing more from the user.
      .filter(r => !r.endedAt || !issues.isClosed(r))
      .filter(r => !r.endedAt || !all.some(b => b.repo === r.repo && b.slug === r.slug && b.startedAt > r.startedAt))
      .sort((a, b) => Number(Boolean(a.endedAt)) - Number(Boolean(b.endedAt)) || b.startedAt - a.startedAt)
  }
  function slotOf(id: string) {
    const run = runs().find(r => r.id === id)
    if (!run) throw new Refused(409, "A newer run has started")
    // Its branch is about to be read, so a new commit on it would be missed.
    if (run.kind === "issues" && builds.get(run.repo)?.isStarting()) throw new Refused(409, "The runner is busy. Try again in a moment.")
    return run.kind === "issues" ? issues : builds.get(run.repo)!
  }

  /** A spec's issues must not change while it is being built. */
  function refuseBusy(slot: typeof issues, repo: string, slug: string) {
    const run = slot.current()
    if (slot.isStarting()) throw new Refused(409, "The runner is busy. Try again in a moment.")
    if (run && !run.endedAt && run.repo === repo && run.slug === slug) throw new Refused(409, "Another run of this spec is in progress")
  }

  return {
    runs,
    specs: issues.specs,
    async start(repo: string, slug: string, sha: string, maxCost: number) {
      const slot = builds.get(repo)
      if (!slot) throw new Refused(403, "This repo is not approved for runs")
      refuseBusy(issues, repo, slug)
      await slot.start(repo, slug, sha, maxCost)
    },
    async writeIssues(repo: string, slug: string, sha: string, maxCost: number, note: string, issueId?: string) {
      const slot = builds.get(repo)
      if (slot) refuseBusy(slot, repo, slug)
      await issues.writeIssues(repo, slug, sha, maxCost, note, issueId)
    },
    archive: issues.archive,
    dismiss: (id: string) => slotOf(id).dismiss(id),
    stop: (id: string) => slotOf(id).stop(id),
    comment: async (id: string, issueId: string, text: string) => slotOf(id).comment(id, issueId, text),
    /** Call it before accepting requests. */
    recover: () => Promise.all(slots.map(s => s.recover())),
  }
}

export type Runner = ReturnType<typeof createRunner>
