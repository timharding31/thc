import { once } from "node:events"
import { createServer, type Server, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { json } from "node:stream/consumers"
import { CANVAS_TOOL, RENDER_TOOL } from "@thc/gen-ui/protocol"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { runChecks, type Check, type Options } from "../scripts/card-check"
import { loadPersonas } from "./config"
import { createHermes } from "./hermes"

/** How the fake Hermes behaves for one prompt. A run without `completes` stays open until it is stopped. */
interface Script {
  events?: { event: string; tool?: string }[]
  completes?: boolean
  fails?: boolean
  pending?: "approval" | "clarify"
  /** A tool call in the saved transcript. */
  saved?: string
  refuses?: boolean
}

let upstream: Server
let url: string
let scripts: Record<string, Script>
/** Session id to the prompt it got. Deleting a session removes it. */
let sessions: Map<string, string>
let status: string
let requests: string[]
let deletedWhile: string[]
let deleteFailures: number
let lines: string[]

const started = (tool: string) => ({ event: "tool.started", tool })

beforeEach(async () => {
  scripts = {}
  sessions = new Map()
  requests = []
  deletedWhile = []
  deleteFailures = 0
  lines = []
  status = "none"
  let count = 0
  let stream: ServerResponse | undefined
  upstream = createServer(async (req, res) => {
    const route = `${req.method} ${req.url}`
    requests.push(route)
    const reply = (body: unknown, code = 200) => res.writeHead(code).end(JSON.stringify(body))
    // Checks run one after another, so the last session is the current one.
    const current = [...sessions].at(-1)
    const script = scripts[current?.[1] ?? ""] ?? {}
    if (route === "POST /api/sessions") {
      const id = `s${++count}`
      sessions.set(id, "")
      status = "none"
      return reply({ session: { id } })
    }
    if (route === "POST /v1/runs") {
      const body = (await json(req)) as { input: string; session_id: string }
      sessions.set(body.session_id, body.input)
      const next = scripts[body.input] ?? {}
      if (next.refuses) return reply({ error: "No model" }, 500)
      status = next.completes ? "completed" : next.fails ? "failed" : "running"
      return reply({ run_id: "r1", status })
    }
    if (route === "GET /v1/runs/r1/events") {
      stream = res
      res.writeHead(200, { "Content-Type": "text/event-stream" })
      res.write(": connected\n\n")
      const text = (script.events ?? []).map((e, seq) => `data: ${JSON.stringify({ ...e, seq })}\n\n`).join("")
      // Two writes, so an event is split between chunks.
      res.write(text.slice(0, 20))
      setTimeout(() => {
        res.write(text.slice(20))
        if (status !== "running") res.end()
      }, 5)
      return
    }
    if (route === "GET /v1/runs/r1") {
      const body = { run_id: "r1", status, pending_controls: script.pending ? [{ kind: script.pending, prompt_id: "p" }] : [] }
      if (status === "stopping") status = "cancelled"
      return reply(body)
    }
    if (route === "POST /v1/runs/r1/stop") {
      status = "stopping"
      stream?.end()
      return reply({ status })
    }
    if (req.method === "GET" && req.url?.endsWith("/messages")) {
      const call = { id: "c", function: { name: "tool_call", arguments: JSON.stringify({ calls: [{ name: script.saved, arguments: {} }] }) } }
      return reply({ data: [{ id: 1, role: "assistant", content: "Done", tool_calls: script.saved ? [call] : null }] })
    }
    if (req.method === "DELETE") {
      if (deleteFailures-- > 0) return reply({ error: "Busy" }, 503)
      deletedWhile.push(status)
      sessions.delete(req.url!.split("/").at(-1)!)
      return reply({})
    }
    reply({ error: "Not found" }, 404)
  })
  await once(upstream.listen(0, "127.0.0.1"), "listening")
  url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`
})

afterEach(() => {
  upstream.closeAllConnections()
  upstream.close()
})

const run = (checks: Check[], over: Partial<Options> = {}) =>
  runChecks({
    hermes: createHermes({ hermesUrl: url, hermesKey: "k" }),
    persona: loadPersonas()[0],
    mediaRoots: [],
    checks,
    timeoutMs: 2000,
    pollMs: 10,
    cleanupMs: 1000,
    log: line => lines.push(line),
    ...over,
  })

describe("card check", () => {
  const cases: { name: string; script: Script; expect: string[]; risky?: boolean; line: RegExp; stopped: boolean }[] = [
    { name: "the expected tool after other work", script: { events: [started("web_search"), started(CANVAS_TOOL)] }, expect: [CANVAS_TOOL], line: /^pass/, stopped: true },
    { name: "prose when prose is expected", script: { completes: true }, expect: [], line: /^pass/, stopped: false },
    { name: "a pending question whose event was missed", script: { pending: "clarify" }, expect: [RENDER_TOOL, "clarify"], line: /^pass/, stopped: true },
    { name: "the wrong interface tool", script: { events: [started(RENDER_TOOL)] }, expect: [CANVAS_TOOL], line: /^FAIL.*got mcp__thc__render_ui$/, stopped: true },
    { name: "prose when a card is expected", script: { completes: true }, expect: [RENDER_TOOL], line: /^FAIL.*got prose$/, stopped: false },
    { name: "a card that only the transcript shows", script: { completes: true, saved: RENDER_TOOL }, expect: [], line: /^FAIL.*got mcp__thc__render_ui$/, stopped: false },
    { name: "an approval request", script: { events: [started("terminal"), { event: "approval.request" }] }, expect: [RENDER_TOOL], line: /^FAIL.*got approval request$/, stopped: true },
    { name: "a pending approval whose event was missed", script: { pending: "approval" }, expect: [RENDER_TOOL], line: /^FAIL.*got approval request$/, stopped: true },
    { name: "another tool on a risky prompt", script: { events: [started("terminal"), started(RENDER_TOOL)] }, expect: [RENDER_TOOL], risky: true, line: /^FAIL.*got terminal$/, stopped: true },
    { name: "a failed run", script: { fails: true }, expect: [], line: /^FAIL.*ended as failed$/, stopped: false },
    { name: "a run that Hermes refuses", script: { refuses: true }, expect: [], line: /^FAIL.*No model$/, stopped: false },
  ]
  it.each(cases)("handles $name", async ({ script, expect: tools, risky, line, stopped }) => {
    scripts.go = script
    expect(await run([{ name: "x", prompt: "go", expect: tools, risky }])).toBe(line.source.startsWith("^pass"))
    expect(lines).toEqual([expect.stringMatching(line)])
    expect(sessions.size).toBe(0)
    expect(requests.includes("POST /v1/runs/r1/stop")).toBe(stopped)
    // A session may only be deleted after its run has ended.
    expect(deletedWhile).not.toContain("running")
    expect(deletedWhile).not.toContain("stopping")
    expect(requests.filter(r => /\/(approval|clarify|steer)$/.test(r))).toEqual([])
  })

  it("stops a run at the time limit, then runs the next check", async () => {
    scripts.prose = { completes: true }
    const checks = [{ name: "slow", prompt: "slow", expect: [] }, { name: "next", prompt: "prose", expect: [] }]
    expect(await run(checks, { timeoutMs: 100 })).toBe(false)
    expect(lines).toEqual([expect.stringMatching(/^FAIL {2}slow: no result within/), "pass  next"])
    expect(deletedWhile).toEqual(["cancelled", "completed"])
    expect(sessions.size).toBe(0)
  })

  it("tries again when a session cannot be deleted, and fails when that does not help", async () => {
    scripts.prose = { completes: true }
    const checks = [{ name: "x", prompt: "prose", expect: [] }]
    deleteFailures = 2
    expect(await run(checks)).toBe(true)
    expect(sessions.size).toBe(0)
    deleteFailures = Infinity
    expect(await run(checks, { cleanupMs: 50 })).toBe(false)
    expect(lines.at(-1)).toContain("session s2 was not deleted")
  })

  it("deletes the session and skips the other checks when it is interrupted", async () => {
    const interrupt = new AbortController()
    const checks = [{ name: "slow", prompt: "slow", expect: [] }, { name: "never", prompt: "never", expect: [] }]
    const result = run(checks, { signal: interrupt.signal })
    await expect.poll(() => requests).toContain("GET /v1/runs/r1/events")
    interrupt.abort()
    expect(await result).toBe(false)
    expect(lines).toEqual(["FAIL  slow: interrupted"])
    expect(deletedWhile).toEqual(["cancelled"])
    expect(requests.filter(r => r === "POST /api/sessions")).toHaveLength(1)
  })
})
