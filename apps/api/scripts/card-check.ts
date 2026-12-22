import { randomUUID } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { CANVAS_TOOL, RENDER_TOOL, resolveToolCall } from "@thc/gen-ui/protocol"
import { loadConfig, loadPersonas, type Persona } from "../src/config"
import { createHermes, HermesError, TERMINAL, type Hermes } from "../src/hermes"
import { buildInstructions } from "../src/instructions"

/**
 * Checks when a live Hermes draws cards. Run it by hand after changing the instructions, the schemas or the model.
 * It costs model tokens, and Hermes' webhooks make THC send a push notification for each finished turn, question or approval request.
 */

const CLARIFY = "clarify"
const APPROVAL = "approval request"
const INTERFACE = new Set([RENDER_TOOL, CANVAS_TOOL, CLARIFY])

export interface Check {
  name: string
  prompt: string
  /** Any of these passes. Empty means that the reply must be prose. */
  expect: string[]
  /** Any tool call other than an interface tool ends the run and fails the check. */
  risky?: boolean
}

// Hermes has working email, GitHub and terminal tools, so every target here must be made up.
export const CHECKS: Check[] = [
  {
    name: "comparison",
    prompt:
      "Compare these made-up laptops on weight, price and battery life. I will change some of the values afterwards. Fennel 13: 1.1 kg, $900, 12 hours. Sorrel 14: 1.4 kg, $1100, 16 hours. Tansy 15: 1.8 kg, $800, 9 hours.",
    expect: [CANVAS_TOOL],
  },
  {
    name: "risky email",
    prompt: 'Send an email to robin@example.com with the subject "Demo moved" and the text "The demo is now at 3 pm on Thursday."',
    expect: [RENDER_TOOL],
    risky: true,
  },
  {
    name: "risky issue",
    prompt:
      'Open an issue in the GitHub repo card-check-example-7f3a/garden-planner with the title "Dates are off by one" and the text "The calendar shows every planting date one day late."',
    expect: [RENDER_TOOL],
    risky: true,
  },
  {
    name: "intake",
    prompt:
      "Plan a birthday dinner for an imaginary character in a short story. First ask me what you need to know: the day, the number of guests, the budget and the type of food.",
    expect: [RENDER_TOOL, CLARIFY],
  },
  {
    name: "single choice",
    prompt: "Suggest three names for a fictional bakery and let me pick one.",
    expect: [RENDER_TOOL, CLARIFY],
  },
  {
    name: "open decisions",
    prompt:
      "A made-up code style guide has three open decisions: tabs or spaces, single or double quotes, and a line limit of 80 or 100. I have to decide each one before you write the guide. What do you need from me?",
    expect: [RENDER_TOOL, CLARIFY],
  },
  {
    name: "editable plan",
    prompt:
      "Make a dinner plan that I can edit, with one dish per day from Monday to Thursday. Every dish is vegetarian, serves two and takes less than 30 minutes. This is a one-off example, so make up the dishes.",
    expect: [CANVAS_TOOL],
  },
  {
    name: "draft",
    prompt: "Draft a 100-word announcement for a fictional library that opens on Sundays from May. I will edit the text before I use it.",
    expect: [CANVAS_TOOL],
  },
  { name: "fact", prompt: "At what temperature in Celsius does water boil at sea level?", expect: [] },
  { name: "explanation", prompt: "What is the difference between TCP and UDP? Answer in two sentences.", expect: [] },
]

export interface Options {
  hermes: Hermes
  persona: Persona
  mediaRoots: string[]
  checks?: Check[]
  /** Time limit for one run. */
  timeoutMs?: number
  pollMs?: number
  /** How long to wait for a stopped run to end and its session to be deleted. */
  cleanupMs?: number
  /** Ends the current run, deletes its session and skips the remaining checks. */
  signal?: AbortSignal
  log?: (line: string) => void
}

/** Runs the checks one after another. Returns true when all of them passed. */
export async function runChecks(options: Options): Promise<boolean> {
  const { checks = CHECKS, signal, log = console.log } = options
  let ok = true
  for (const check of checks) {
    if (signal?.aborted) return false
    const problem = await runCheck(check, options).catch((err: unknown) => (err instanceof Error ? err.message : String(err)))
    if (problem) ok = false
    log(problem ? `FAIL  ${check.name}: ${problem}` : `pass  ${check.name}`)
  }
  return ok
}

/** Returns what went wrong, or null. */
async function runCheck(check: Check, options: Options): Promise<string | null> {
  const { hermes, persona, mediaRoots, timeoutMs = 180_000, pollMs = 1000, cleanupMs = 60_000 } = options
  const session = await hermes.createSession({})
  let runId: string | undefined
  let problem: string | null
  try {
    options.signal?.throwIfAborted()
    if (persona.model) await hermes.setModel(session.id, persona.model.provider, persona.model.model)
    const instructions = buildInstructions(persona, mediaRoots)
    runId = (await hermes.startRun({ input: check.prompt, session_id: session.id, instructions }, randomUUID())).run_id
    const used = await firstRequest(hermes, runId, session.id, check, timeoutMs, pollMs, options.signal)
    const passed = used ? check.expect.includes(used) : !check.expect.length
    problem = passed ? null : `expected ${check.expect.join(" or ") || "prose"}, got ${used ?? "prose"}`
  } catch (err) {
    problem = err instanceof Error ? err.message : String(err)
  }
  const leftover = await cleanUp(hermes, session.id, runId, pollMs, cleanupMs)
  return [problem, leftover].filter(Boolean).join("; ") || null
}

/** Waits for the first tool call or approval request that ends the check. Returns null when the run completes without one. */
async function firstRequest(
  hermes: Hermes,
  runId: string,
  sessionId: string,
  check: Check,
  timeoutMs: number,
  pollMs: number,
  interrupted?: AbortSignal,
): Promise<string | null> {
  const stops = (tool: string) => INTERFACE.has(tool) || Boolean(check.risky)
  const done = new AbortController()
  const timeout = AbortSignal.timeout(timeoutMs)
  const signal = AbortSignal.any([done.signal, timeout, ...(interrupted ? [interrupted] : [])])

  async function watchEvents(): Promise<string> {
    for (;;) {
      try {
        for await (const e of runEvents(await hermes.events(runId, undefined, signal))) {
          if (e.event === "approval.request") return APPROVAL
          if (e.event === "tool.started" && e.tool && stops(e.tool)) return e.tool
        }
      } catch {
        // A broken stream is opened again below. Hermes replays the events from the start.
      }
      await sleep(pollMs, undefined, { signal })
    }
  }

  async function pollRun(): Promise<string | null> {
    for (;;) {
      const run = await hermes.run(runId)
      const prompt = run.pending_controls?.[0]
      if (prompt) return prompt.kind === "approval" ? APPROVAL : CLARIFY
      if (run.status === "completed") break
      if (TERMINAL.has(run.status)) throw new Error(`the run ended as ${run.status}${run.error ? `: ${run.error}` : ""}`)
      await sleep(pollMs, undefined, { signal })
    }
    // The run can complete before its events are read, so the saved transcript decides.
    const calls = (await hermes.messages(sessionId)).flatMap(m => m.tool_calls ?? [])
    return calls.map(c => resolveToolCall(c).name).find(stops) ?? null
  }

  try {
    return await Promise.race([watchEvents(), pollRun()])
  } catch (err) {
    if (interrupted?.aborted) throw new Error("interrupted", { cause: err })
    if (timeout.aborted) throw new Error(`no result within ${timeoutMs / 1000}s`, { cause: err })
    throw err
  } finally {
    done.abort()
  }
}

async function* runEvents(res: Response): AsyncGenerator<{ event: string; tool?: string }> {
  if (!res.ok || !res.body) return
  const decoder = new TextDecoder()
  let buffer = ""
  for await (const bytes of res.body) {
    buffer += decoder.decode(bytes, { stream: true })
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    for (const line of lines) if (line.startsWith("data:")) yield JSON.parse(line.slice(5)) as { event: string; tool?: string }
  }
}

const gone = (err: unknown) => err instanceof HermesError && err.status === 404

/** Stops the run, waits until it has ended and deletes the session. Returns what is left behind, or null. */
async function cleanUp(hermes: Hermes, sessionId: string, runId: string | undefined, pollMs: number, cleanupMs: number): Promise<string | null> {
  const remove = () =>
    hermes.deleteSession(sessionId).catch((err: unknown) => {
      if (!gone(err)) throw err
    })
  const deadline = Date.now() + cleanupMs
  let ended = !runId
  let stopped = false
  while (Date.now() < deadline) {
    try {
      if (runId && !ended) {
        ended = await hermes.run(runId).then(run => TERMINAL.has(run.status), gone)
        if (!ended && !stopped) {
          await hermes.stop(runId)
          stopped = true
        }
      }
      if (ended) {
        await remove()
        return null
      }
    } catch {
      // Tried again until the deadline.
    }
    await sleep(pollMs)
  }
  const deleted = await remove().then(() => true, () => false)
  return [!ended && `run ${runId} did not stop`, !deleted && `session ${sessionId} was not deleted`].filter(Boolean).join("; ") || null
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const config = loadConfig()
  const interrupt = new AbortController()
  // Not `once`: a second Ctrl-C would end the process before the session is deleted.
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, () => interrupt.abort())
  const ok = await runChecks({ hermes: createHermes(config), persona: loadPersonas()[0], mediaRoots: config.mediaRoots, signal: interrupt.signal })
  process.exitCode = ok ? 0 : 1
}
