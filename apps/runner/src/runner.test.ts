/* oxlint-disable landmines/no-cold-start-in-test -- the runner drives git and shell scripts, and these take milliseconds to start */
import { execFileSync } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { once } from "node:events"
import { request } from "node:http"
import { tmpdir } from "node:os"
import path from "node:path"
import { text as readText } from "node:stream/consumers"
import { beforeEach, expect, it, onTestFinished, vi } from "vitest"
import { createRunner, type Runner, type RunnerConfig } from "./runner.ts"
import { createRunnerServer } from "./server.ts"
import { readCost, readFailure } from "./spec.ts"

const REPO = "me/app"
const CLAUDE_TS = path.join(import.meta.dirname, "claude.ts")
let dir: string
let work: string
let config: RunnerConfig
let runner: Runner

const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()
const script = (file: string, body: string) => {
  writeFileSync(file, `#!/bin/bash\n${body}\n`)
  chmodSync(file, 0o755)
}
/** Stands in for loop.sh. SPEC is the spec's directory, and `finish <id>` marks an issue done. */
const loop = (body: string) =>
  script(
    config.loop,
    `SPEC=$1
finish() { node -e 'const fs=require("fs"),f=process.argv[1],s=JSON.parse(fs.readFileSync(f));s.issues.find(i=>i.id===process.argv[2]).status="done";fs.writeFileSync(f,JSON.stringify(s))' "$SPEC/spec.json" "$1"; }
${body}`,
  )
const issue = (id: string, over = {}) => ({ id, title: `Issue ${id}`, status: "ready", blocked_by: [], body: `issues/${id}.md`, ...over })

/** Pushes a branch that holds a spec of the same name, and returns its commit. */
function pushSpec(slug: string, issues: object[], over = {}): string {
  sh(work, "checkout", "-q", "-B", slug, "main")
  mkdirSync(path.join(work, "specs", slug, "issues"), { recursive: true })
  writeFileSync(path.join(work, "specs", slug, "spec.json"), JSON.stringify({ title: `Spec ${slug}`, issues, ...over }))
  for (const id of ["a", "b"]) writeFileSync(path.join(work, "specs", slug, "issues", `${id}.md`), `# ${id}\n\n## Comments\n`)
  sh(work, "add", ".")
  sh(work, "commit", "-qm", slug)
  sh(work, "push", "-qf", "origin", slug)
  return sh(work, "rev-parse", "HEAD")
}
const onGitHub = (slug: string, file: string) => sh(path.join(dir, "origin.git"), "show", `${slug}:specs/${slug}/${file}`)
/** The job in progress, or the last one. */
const current = () => runner.runs()[0] ?? null
const ended = () => vi.waitFor(() => expect(current()?.endedAt).toBeTruthy(), { timeout: 10_000 })

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "runner-"))
  work = path.join(dir, "work")
  const bin = path.join(dir, "bin")
  mkdirSync(bin)
  script(path.join(bin, "gh"), `printf '%s\\n' "$@" >> "${dir}/gh.args"; case "$*" in *headRefName*) echo '[]';; *) echo https://github.com/me/app/pull/7;; esac`)
  script(path.join(bin, "claude"), `printf '%s\\n' "$@" >> "${dir}/claude.args"`)
  vi.stubEnv("PATH", `${bin}:${process.env.PATH}`)
  for (const role of ["AUTHOR", "COMMITTER"]) {
    vi.stubEnv(`GIT_${role}_NAME`, "t")
    vi.stubEnv(`GIT_${role}_EMAIL`, "t@example.com")
  }
  onTestFinished(() => void vi.unstubAllEnvs())
  sh(dir, "init", "-q", "--bare", "-b", "main", "origin.git")
  sh(dir, "clone", "-q", "origin.git", "work")
  sh(work, "checkout", "-q", "-B", "main")
  writeFileSync(path.join(work, "README"), "x")
  sh(work, "add", ".")
  sh(work, "commit", "-qm", "first")
  sh(work, "push", "-q", "origin", "main")
  config = {
    home: path.join(dir, "home"), loop: path.join(dir, "loop.sh"), archive: path.join(dir, "archive.mjs"), claude: `${process.execPath} --disable-warning=ExperimentalWarning ${CLAUDE_TS}`,
    defaultCost: 50, maxCost: 100, repos: { [REPO]: { setup: "true" } }, remote: () => path.join(dir, "origin.git"),
  }
  runner = createRunner(config)
})

it("lists only branches with open issues in a spec of their own name", async () => {
  pushSpec("ready", [issue("a", { status: "done" }), issue("b")])
  pushSpec("finished", [issue("a", { status: "done" })])
  pushSpec("undecomposed", [])
  sh(work, "push", "-q", "origin", "ready:other-name")
  expect((await runner.specs()).specs).toMatchObject([{ repo: REPO, slug: "ready", title: "Spec ready", done: 1, total: 2 }])
})

it("lists a branch fresh from main, but not one whose spec main has archived", async () => {
  pushSpec("demo", [issue("a")])
  sh(work, "push", "-q", "origin", "demo:main")
  expect((await runner.specs()).specs).toMatchObject([{ slug: "demo" }])
  mkdirSync(path.join(work, "specs/archive"))
  sh(work, "mv", "specs/demo", "specs/archive/demo")
  sh(work, "commit", "-qm", "archive")
  sh(work, "push", "-q", "origin", "demo:main")
  expect((await runner.specs()).specs).toEqual([])
})

/** Merges a branch into main. Its spec stays where it is. */
function merge(slug: string) {
  sh(work, "checkout", "-q", "main")
  sh(work, "merge", "-q", "--no-edit", slug)
  sh(work, "push", "-q", "origin", "main")
}

it("holds a spec back until every spec before it has merged", async () => {
  pushSpec("first", [issue("a", { status: "done" }), issue("b")])
  const second = pushSpec("second", [issue("a")], { after: ["first"] })
  const third = pushSpec("third", [], { after: ["second"] })
  const { specs, unplanned } = await runner.specs()
  expect(Object.fromEntries([...specs, ...unplanned].map(s => [s.slug, s.waitsFor]))).toEqual({ first: [], second: ["Spec first"], third: ["Spec second", "Spec first"] })
  await expect(runner.start(REPO, "second", second, 20)).rejects.toThrow("Spec first")
  await expect(runner.writeIssues(REPO, "third", third, 20, "")).rejects.toThrow("Spec second")

  pushSpec("first", [issue("a", { status: "done" }), issue("ship-pr")])
  merge("first")
  expect((await runner.specs()).specs).toMatchObject([{ slug: "second", waitsFor: [] }])
})

it("does not hang on specs that wait for each other", async () => {
  pushSpec("one", [issue("a")], { after: ["two"] })
  pushSpec("two", [issue("a")], { after: ["one"] })
  expect((await runner.specs()).specs.map(s => s.waitsFor.length)).toEqual([1, 1])
})

it("treats a spec that merged with only wrap-up issues open as merged, and archives it in a pull request", async () => {
  const sha = pushSpec("demo", [issue("a", { status: "done" }), issue("ship-pr", { status: "claimed" })])
  loop("exit 1")
  await runner.start(REPO, "demo", sha, 20)
  await ended()
  expect((await runner.specs()).specs).toMatchObject([{ slug: "demo" }])
  expect(current()).toMatchObject({ slug: "demo", outcome: "stuck" })

  sh(work, "fetch", "-q")
  merge("origin/demo")
  expect(await runner.specs()).toMatchObject({ specs: [], unplanned: [], merged: [{ repo: REPO, prUrl: null, specs: [{ slug: "demo", open: ["Issue ship-pr"] }] }] })
  expect(current()).toBeNull()
  await expect(runner.start(REPO, "demo", sh(work, "rev-parse", "origin/demo"), 20)).rejects.toThrow("already merged")

  writeFileSync(config.archive, `import { execFileSync } from "node:child_process"
import { mkdirSync } from "node:fs"
const [, ...slugs] = process.argv.slice(2)
mkdirSync("specs/archive", { recursive: true })
for (const slug of slugs) execFileSync("git", ["mv", "specs/" + slug, "specs/archive/" + slug])
console.log(JSON.stringify({ otherReferences: ["docs/x.md:1:specs/demo"] }))`)
  await expect(runner.archive(REPO, ["demo", "other"])).rejects.toMatchObject({ status: 409 })
  expect(await runner.archive(REPO, ["demo"])).toBe("https://github.com/me/app/pull/7")
  const branch = sh(path.join(dir, "origin.git"), "branch", "--list", "archive-specs-*", "--format=%(refname:short)")
  expect(sh(path.join(dir, "origin.git"), "ls-tree", "--name-only", `${branch}:specs`)).toBe("archive")
  expect(sh(path.join(dir, "origin.git"), "ls-tree", "--name-only", "main:specs")).toBe("demo")
  expect(readFileSync(path.join(dir, "gh.args"), "utf8")).toMatch(/- demo \(marks as done: Issue ship-pr\)[^]*docs\/x\.md/)
})

it("opens no second pull request while one that archives specs is open", async () => {
  pushSpec("demo", [issue("a", { status: "done" })])
  merge("demo")
  script(path.join(dir, "bin/gh"), `echo '[{"url":"https://github.com/me/app/pull/8","headRefName":"archive-specs-1"}]'`)
  expect((await runner.specs()).merged).toMatchObject([{ prUrl: "https://github.com/me/app/pull/8" }])
  await expect(runner.archive(REPO, ["demo"])).rejects.toThrow("already open")
})

it("runs a spec to the end, then pushes the state that loop.sh left uncommitted", async () => {
  const sha = pushSpec("demo", [issue("a"), issue("b", { blocked_by: ["a"] })])
  loop(`echo " ╰─ 1m00s   \\$1.5/$MAX_COST"; finish a; finish b; echo "Done (\\$2.25 spent)"`)
  await runner.start(REPO, "demo", sha, 20)
  await expect(runner.start(REPO, "demo", sha, 20)).rejects.toMatchObject({ status: 409 })
  await ended()
  expect(current()).toMatchObject({ outcome: "finished", reason: null, cost: 2.25, maxCost: 20, prUrl: "https://github.com/me/app/pull/7" })
  expect(JSON.parse(onGitHub("demo", "spec.json")).issues).toMatchObject([{ status: "done" }, { status: "done" }])
})

it.each([
  ["an exit code of 0 with open issues", "exit 0", "cost_cap", "cap with 1 issue open"],
  ["a loop that gives up", `printf '\\n✖  a has failed 3 time(s)\\n\\n   · tests failed\\n'; exit 1`, "stuck", "a has failed 3 time(s)\n· tests failed"],
  ["a crash", "exit 7", "stuck", "code 7"],
])("does not call %s finished", async (_name, body, outcome, reason) => {
  loop(body)
  await runner.start(REPO, "demo", pushSpec("demo", [issue("a")]), 20)
  await ended()
  expect(current()).toMatchObject({ outcome, reason: expect.stringContaining(reason) })
})

it("refuses a branch that moved, an unapproved repo, a high cap and a finished spec", async () => {
  const old = pushSpec("demo", [issue("a")])
  const sha = pushSpec("demo", [issue("a"), issue("b")])
  await expect(runner.start(REPO, "demo", old, 20)).rejects.toThrow("has changed")
  await expect(runner.start("me/other", "demo", sha, 20)).rejects.toMatchObject({ status: 403 })
  await expect(runner.start("constructor", "demo", sha, 20)).rejects.toMatchObject({ status: 403 })
  await expect(runner.start(REPO, "--upload-pack=x", sha, 20)).rejects.toMatchObject({ status: 400 })
  for (const cap of [101, 0, NaN]) await expect(runner.start(REPO, "demo", sha, cap)).rejects.toMatchObject({ status: 400 })
  await expect(runner.start(REPO, "done", pushSpec("done", [issue("a", { status: "done" })]), 20)).rejects.toThrow("no open issues")
  expect(current()).toBeNull()
})

it("stops the loop and everything it started", async () => {
  const sha = pushSpec("demo", [issue("a")])
  loop(`sleep 300 & echo $! > "${dir}/pid"; wait`)
  await runner.start(REPO, "demo", sha, 20)
  await vi.waitFor(() => expect(readFileSync(path.join(dir, "pid"), "utf8")).toMatch(/\d/))
  runner.stop(current()!.id)
  await ended()
  expect(current()).toMatchObject({ outcome: "stopped", reason: null })
  await vi.waitFor(() => expect(() => process.kill(Number(readFileSync(path.join(dir, "pid"), "utf8")), 0)).toThrow())
})

it("holds a comment until the loop calls claude, and adds it to that prompt", async () => {
  const sha = pushSpec("demo", [issue("a", { status: "claimed" }), issue("b")])
  const go = path.join(dir, "go")
  loop(`until [ -e "${go}" ]; do sleep 0.05; done
$CLAUDE_CMD --permission-mode auto -p "Build a"
git status --porcelain > "${dir}/dirt"
finish a; finish b`)
  await runner.start(REPO, "demo", sha, 20)
  const { id } = current()!
  await runner.comment(id, "a", "Use the blue one\nnot the red one")
  await runner.comment(id, "b", "Later")
  expect(sh(path.join(config.home, "repos/me--app"), "status", "--porcelain")).toBe("")
  writeFileSync(go, "")
  await ended()
  const args = readFileSync(path.join(dir, "claude.args"), "utf8")
  expect(args).toMatch(/Build a\n\nNew comments[^]*Use the blue one\nnot the red one/)
  expect(args).not.toContain("Later")
  expect(readFileSync(path.join(dir, "dirt"), "utf8")).toBe("")
  expect(onGitHub("demo", "issues/a.md")).toMatch(/## Comments\n- [\d-]+ \(human\): Use the blue one\n {2}not the red one$/)
  expect(onGitHub("demo", "issues/b.md")).toContain("Later")
  await runner.comment(id, "a", "After the end")
  expect(onGitHub("demo", "issues/a.md")).toContain("After the end")
  await expect(runner.comment(id, "nope", "x")).rejects.toMatchObject({ status: 404 })
})

it("lets an issue that used up its attempts be tried again", async () => {
  const failed = { reason: "verification failed", detail: "x" }
  loop(`echo "$ISSUE_ATTEMPT_LIMIT" > "${dir}/limit"`)
  await runner.start(REPO, "demo", pushSpec("demo", [issue("a", { attempts: [failed, failed, failed] })]), 20)
  await ended()
  expect(readFileSync(path.join(dir, "limit"), "utf8").trim()).toBe("6")
})

it("keeps unfinished work when a spec resumes, and stashes it when another one starts", async () => {
  const checkout = path.join(config.home, "repos/me--app")
  loop(`echo half > half.txt; exit 1`)
  await runner.start(REPO, "one", pushSpec("one", [issue("a")]), 20)
  await ended()
  const { specs } = await runner.specs()
  loop(`cat half.txt > "${dir}/seen"; exit 1`)
  await runner.start(REPO, "one", specs[0].sha, 20)
  await ended()
  expect(readFileSync(path.join(dir, "seen"), "utf8")).toBe("half\n")
  await runner.start(REPO, "two", pushSpec("two", [issue("a")]), 20)
  await ended()
  expect(existsSync(path.join(checkout, "half.txt"))).toBe(false)
  expect(sh(checkout, "stash", "list")).toContain("left on one")
})

/** Stands in for a Claude session that writes issues. `body` runs in the checkout, then Claude's last message is `reply`. */
const claude = (body: string, reply = "Wrote 1 issue", over = {}) =>
  script(
    path.join(dir, "bin/claude"),
    `printf '%s\\n' "$@" > "${dir}/claude.args"
${body}
echo '${JSON.stringify({ total_cost_usd: 3.5, is_error: false, result: reply, subtype: "success", type: "result", ...over })}'`,
  )
const WRITE = `echo '${JSON.stringify({ title: "Spec plan", issues: [issue("a")] })}' > specs/plan/spec.json; echo '# a' > specs/plan/issues/a.md`

/** Puts a spec without issues on main, and returns main's commit. */
function planOnMain(): string {
  const sha = pushSpec("plan", [])
  sh(work, "push", "-q", "origin", "plan:main", ":plan")
  return sha
}

it("lists specs without issues from main and from their own branch", async () => {
  planOnMain()
  pushSpec("drafted", [])
  pushSpec("ready", [issue("a")])
  const { specs, unplanned } = await runner.specs()
  expect(specs.map(s => s.slug)).toEqual(["ready"])
  expect(unplanned.map(s => s.slug)).toEqual(["drafted", "plan"])
})

it("builds a spec whose issues are on main, on a new branch or on a merged one that is behind", async () => {
  pushSpec("demo", [])
  merge("demo")
  const spec = path.join(work, "specs/demo/spec.json")
  writeFileSync(spec, JSON.stringify({ title: "Spec demo", issues: [issue("a")] }))
  sh(work, "commit", "-qam", "issues")
  sh(work, "push", "-q", "origin", "main")
  const sha = sh(work, "rev-parse", "HEAD")
  const listed = { slug: "demo", sha, done: 0, total: 1 }
  expect((await runner.specs()).specs).toMatchObject([listed])
  sh(work, "push", "-q", "origin", ":demo")
  const { specs, unplanned, merged } = await runner.specs()
  expect(specs).toMatchObject([listed])
  expect([...unplanned, ...merged]).toEqual([])

  loop("finish a")
  await runner.start(REPO, "demo", sha, 5)
  await ended()
  expect(current()?.outcome).toBe("finished")
  expect(JSON.parse(onGitHub("demo", "spec.json")).issues[0].status).toBe("done")
  expect(sh(path.join(dir, "origin.git"), "rev-parse", "main")).toBe(sha)
})

it("has issues written on the spec's branch, which is then ready to run", async () => {
  const sha = planOnMain()
  loop(`[ "$2" = --check ]`)
  claude(WRITE)
  await runner.writeIssues(REPO, "plan", sha, 20, "Keep it small")
  await ended()
  expect(current()).toMatchObject({ kind: "issues", outcome: "finished", reason: null, cost: 3.5, issues: [{ id: "a", state: "ready" }] })
  expect(readFileSync(path.join(dir, "claude.args"), "utf8")).toMatch(/--max-budget-usd\n20\n[^]*\/to-issues specs\/plan\n[^]*Keep it small/)
  expect(await runner.specs()).toMatchObject({ specs: [{ slug: "plan", total: 1 }], unplanned: [] })
  await expect(runner.writeIssues(REPO, "plan", sha, 20, "")).rejects.toMatchObject({ status: 409 })
})

it.each([
  ["Claude has a question", () => claude(WRITE, "I read the spec.\n\n**QUESTION:** Which rooms?"), "question", "Which rooms?"],
  ["Claude changes nothing", () => claude("true", "There is nothing to split"), "stuck", "nothing to split"],
  ["the budget runs out", () => claude(WRITE, "", { subtype: "error_max_budget_usd", is_error: true }), "cost_cap", "$20 cap"],
  ["Claude changed other files", () => claude(`${WRITE}; echo x > other.txt`), "stuck", "other.txt"],
  ["Claude committed", () => claude(`${WRITE}; git add .; git commit -qm x`), "stuck", "nothing was pushed"],
  ["loop.sh refuses the issues", () => (claude(WRITE), loop(`printf '\n✖  a: no criteria\n'; exit 1`)), "stuck", "no criteria"],
])("pushes no issues when %s", async (_name, arrange, outcome, reason) => {
  const sha = planOnMain()
  loop("exit 0")
  arrange()
  await runner.writeIssues(REPO, "plan", sha, 20, "")
  await ended()
  expect(current()).toMatchObject({ outcome, reason: expect.stringContaining(reason), issues: [] })
  expect(await runner.specs()).toMatchObject({ specs: [], unplanned: [{ slug: "plan" }] })
})

it("passes the question back with the answer, and starts from a clean checkout", async () => {
  const sha = planOnMain()
  loop("exit 0")
  claude(`${WRITE}; echo x > left.txt`, "Some rooms have no plan.\n\nQUESTION: Which rooms?")
  await runner.writeIssues(REPO, "plan", sha, 20, "")
  await ended()
  claude(`[ -e left.txt ] || ${WRITE.replace("; ", " && ")}`)
  await runner.writeIssues(REPO, "plan", sha, 20, "All of them")
  await ended()
  expect(current()?.outcome).toBe("finished")
  expect(readFileSync(path.join(dir, "claude.args"), "utf8")).toMatch(/Some rooms have no plan\.\n\nWhich rooms\?\n\nThe user answered:\nAll of them/)
})

it("has the issue that a build is stuck on rewritten, then lets the build go on", async () => {
  const sha = pushSpec("demo", [issue("a", { status: "done" }), issue("b", { attempts: [{ reason: "tests failed" }] })])
  loop(`[ "$2" = --check ] && exit; mkdir -p $SPEC/attempts; echo log > $SPEC/attempts/b.log; exit 1`)
  await runner.start(REPO, "demo", sha, 20)
  await expect(runner.writeIssues(REPO, "demo", sha, 20, "", "b")).rejects.toMatchObject({ status: 409 })
  await ended()
  const tip = () => sh(path.join(dir, "origin.git"), "rev-parse", "demo")
  const rewrite = (issues: object[]) => claude(`cat specs/demo/attempts/b.log > "${dir}/seen"; echo '${JSON.stringify({ title: "Spec demo", issues })}' > specs/demo/spec.json`)

  await expect(runner.writeIssues(REPO, "demo", tip(), 20, "", "a")).rejects.toThrow("is done")
  rewrite([issue("a"), issue("b")])
  await runner.writeIssues(REPO, "demo", tip(), 20, "", "b")
  await ended()
  expect(current()).toMatchObject({ kind: "issues", outcome: "stuck", reason: expect.stringContaining("Issue a") })

  rewrite([issue("a", { status: "done" }), issue("b1"), issue("b2")])
  await runner.writeIssues(REPO, "demo", tip(), 20, "Split it", "b")
  await ended()
  expect(readFileSync(path.join(dir, "claude.args"), "utf8")).toMatch(/\/to-issues specs\/demo --replan b\n[^]*Split it/)
  expect(readFileSync(path.join(dir, "seen"), "utf8")).toBe("log\n")
  // The build that was stuck is no longer news.
  expect(runner.runs()).toMatchObject([{ kind: "issues", issueId: "b", outcome: "finished" }])
  expect((await runner.specs()).specs).toMatchObject([{ slug: "demo", done: 1, total: 3 }])
})

it("dismisses a run that ended, and keeps its spec", async () => {
  const sha = pushSpec("demo", [issue("a")])
  const go = path.join(dir, "go")
  loop(`until [ -e "${go}" ]; do sleep 0.05; done; exit 1`)
  await runner.start(REPO, "demo", sha, 20)
  const { id } = current()!
  expect(() => runner.dismiss(id)).toThrow("in progress")
  writeFileSync(go, "")
  await ended()
  runner.dismiss(id)
  expect(runner.runs()).toEqual([])
  expect(createRunner(config).runs()).toEqual([])
  expect((await runner.specs()).specs).toMatchObject([{ slug: "demo" }])
})

it("builds one spec per repo and writes issues at the same time, and stops only what it is told to", async () => {
  config.repos["me/other"] = { setup: "true" }
  runner = createRunner(config)
  const plan = planOnMain()
  const one = pushSpec("one", [issue("a")])
  const two = pushSpec("two", [issue("a")])
  const go = path.join(dir, "go")
  const wait = `until [ -e "${go}" ]; do sleep 0.05; done`
  loop(`[ "$2" = --check ] && exit; ${wait}; finish a`)
  claude(`${wait}; ${WRITE}`)
  await runner.start(REPO, "one", one, 20)
  await runner.start("me/other", "two", two, 20)
  await runner.writeIssues(REPO, "plan", plan, 20, "")
  expect(runner.runs().map(r => [r.repo, r.slug, r.endedAt])).toEqual(expect.arrayContaining([[REPO, "one", null], ["me/other", "two", null], [REPO, "plan", null]]))
  await expect(runner.start(REPO, "two", two, 20)).rejects.toMatchObject({ status: 409 })
  await expect(runner.writeIssues("me/other", "plan", plan, 20, "")).rejects.toMatchObject({ status: 409 })

  runner.stop(runner.runs().find(r => r.slug === "two")!.id)
  await vi.waitFor(() => expect(runner.runs().find(r => r.slug === "two")?.outcome).toBe("stopped"), { timeout: 10_000 })
  expect(runner.runs().filter(r => !r.endedAt)).toHaveLength(2)
  writeFileSync(go, "")
  await ended()
  expect(Object.fromEntries(runner.runs().map(r => [r.slug, r.outcome]))).toEqual({ one: "finished", two: "stopped", plan: "finished" })
  expect(await runner.specs()).toMatchObject({ specs: expect.arrayContaining([expect.objectContaining({ slug: "plan", total: 1 })]) })
})

it("drops written issues from the list once their spec is built, and takes no comment on them", async () => {
  const sha = planOnMain()
  loop("exit 0")
  claude(WRITE)
  await runner.writeIssues(REPO, "plan", sha, 20, "")
  await ended()
  const { id } = current()!
  await runner.comment(id, "a", "Before the build")
  expect(onGitHub("plan", "issues/a.md")).toContain("Before the build")
  loop("finish a")
  await runner.start(REPO, "plan", sh(path.join(dir, "origin.git"), "rev-parse", "plan"), 20)
  await expect(runner.comment(id, "a", "Too late")).rejects.toMatchObject({ status: 409 })
  await ended()
  expect(runner.runs()).toMatchObject([{ kind: "run", slug: "plan", outcome: "finished" }])
})

it("records a run that a restart cut short", async () => {
  loop("exit 1")
  await runner.start(REPO, "demo", pushSpec("demo", [issue("a")]), 20)
  await ended()
  const file = path.join(config.home, "runs/me--app.json")
  // An older runner left its record here, without a kind.
  writeFileSync(path.join(config.home, "run.json"), JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), kind: undefined, endedAt: null, outcome: null }))
  rmSync(file)
  runner = createRunner(config)
  await runner.recover()
  expect(current()).toMatchObject({ kind: "run", outcome: "interrupted", endedAt: expect.any(Number) })
})

it("answers over its socket", async () => {
  const server = createRunnerServer(runner).listen(path.join(dir, "s"))
  onTestFinished(() => void server.close())
  await once(server, "listening")
  const call = async (method: string, url: string, body = "") => {
    const req = request({ socketPath: path.join(dir, "s"), method, path: url }).end(body)
    const [res] = await once(req, "response")
    return [res.statusCode, JSON.parse(await readText(res))]
  }
  expect(await call("GET", "/runs")).toEqual([200, { runs: [] }])
  expect(await call("POST", "/start", JSON.stringify({ repo: "x/y", slug: "a", sha: "b", maxCost: 1 }))).toMatchObject([403, {}])
  expect(await call("POST", "/start", "{}")).toEqual([400, { error: "repo is missing" }])
  expect(await call("POST", "/stop", "null")).toMatchObject([400, {}])
  expect(await call("GET", "/etc/passwd")).toMatchObject([404, {}])
})

it("reads the spend from loop.sh's lines, not from the agent's", () => {
  expect(readCost("│ ⟳ iteration 2/50   ◈ opus   $3.5/50   1 open\n │ · it costs $9/10 spent\n")).toBe(3.5)
  expect(readCost("Stopped at $51.2 of the $50 ceiling; 2 issue(s) still open.")).toBe(51.2)
  expect(readCost("")).toBe(0)
  expect(readFailure("all fine")).toBeNull()
})
