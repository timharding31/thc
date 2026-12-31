import { createHmac, randomUUID, timingSafeEqual } from "node:crypto"
import type { Run } from "@thc/runner/types"
import { z } from "zod"
import { now, type Db } from "./db"
import type { EventBus } from "./events"
import type { Feedback } from "./feedback"
import type { Hermes, HermesSession, Prompt } from "./hermes"
import type { Idea } from "./mcp"
import type { Notification, Push } from "./push"
import type { Threads } from "./threads"

export interface InboxItem {
  id: string
  bucket: "needs_you" | "worth_seeing"
  kind: "approval" | "clarify" | "other" | "finished" | "failed" | "idea" | "run" | "feedback"
  sessionId: string
  platform: string
  personaId: string | null
  title: string
  summary: string
  prompt: Prompt | null
  idea: Pick<Idea, "target" | "proposal" | "sources"> | null
  createdAt: number
  resolvedAt: number | null
}

const MAX_AGE_SECONDS = 600
/** Quick replies do not deserve an inbox row. A push is enough. */
const LONG_RUN_SECONDS = 60
/** Phones shorten long notifications, so a longer command cannot be allowed from one. */
const MAX_NOTIFICATION_COMMAND = 100
export const MAX_DAILY_FEEDBACK = 20

export function verifySignature(raw: string, header: string | undefined, secret: string): boolean {
  if (!secret || !header) return false
  const expected = Buffer.from("sha256=" + createHmac("sha256", secret).update(raw).digest("hex"))
  const given = Buffer.from(header)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

const payloadSchema = z.object({
  hook_event_name: z.string(),
  delivery_id: z.string().min(1),
  timestamp: z.string(),
  session_id: z.string().default(""),
  extra: z.record(z.string(), z.unknown()).default({}),
})
type Payload = z.infer<typeof payloadSchema>

export const suggestionId = (repo: string, slug: string) => `run:${repo}/${slug}`

export type Inbox = ReturnType<typeof createInbox>

export function createInbox(db: Db, hermes: Hermes, threads: Threads, push: Push, bus: EventBus, settleMs = 1500) {
  const insert = db.prepare(`INSERT OR IGNORE INTO inbox (id, bucket, kind, session_id, platform, title, summary, prompt, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  const resolveOne = db.prepare("UPDATE inbox SET resolved_at = ? WHERE id = ? AND resolved_at IS NULL")

  function resolve(id: string): boolean {
    const changed = resolveOne.run(now(), id).changes > 0
    if (changed) bus.emit({ type: "inbox" })
    return changed
  }

  const titleOf = (s: HermesSession) => threads.summarize(s).title

  async function promptOpened(p: Payload) {
    const kind = String(p.extra.kind ?? "")
    const promptId = String(p.extra.prompt_id ?? "")
    if (!promptId || !p.session_id) return
    const params = (p.extra.params ?? {}) as Partial<Prompt>
    const session = await hermes.session(p.session_id)
    if (threads.isRemoved(session.id)) return
    const known = kind === "approval" || kind === "clarify"
    const summary =
      kind === "approval" ? (params.command ?? params.description ?? "") : kind === "clarify" ? cleanQuestion(params.question ?? "") : "Hermes needs a credential"
    const prompt: Prompt | null = known
      ? { ...params, kind, prompt_id: promptId, execution_generation: Number(p.extra.execution_generation), choices: params.choices ?? [] }
      : null
    insert.run(promptId, "needs_you", known ? kind : "other", session.id, session.source, titleOf(session), summary, prompt && JSON.stringify(prompt), now())
    bus.emit({ type: "inbox" })
    threads.changed(session.id)
    // Signal already notifies for its own chats.
    if (session.source === "signal") return
    const run =
      prompt?.kind === "approval" && session.source === "api_server"
        ? await threads.activeRun(session.id).catch(err => console.error("run lookup failed", (err as Error).message))
        : null
    await push.send({
      title: kind === "approval" ? "Approve a command?" : titleOf(session),
      body: summary.slice(0, 200),
      url: session.source === "api_server" ? `/t/${session.id}` : "/inbox",
      tag: session.id,
      itemId: promptId,
      answer: prompt && run ? answerData(prompt, run.runId) : undefined,
    })
  }

  async function turnEnded(p: Payload) {
    const platform = String(p.extra.platform ?? "")
    if (!p.session_id || (platform !== "api_server" && platform !== "cron" && platform !== "signal")) return
    // The hook fires just before Hermes commits the turn.
    if (settleMs > 0) await new Promise(r => setTimeout(r, settleMs))
    const session = await hermes.session(p.session_id)
    if (session.is_internal_child || (session.source !== platform)) return
    if (session.end_reason === "cron_suppressed") return
    if (platform === "api_server") {
      await threads.activeRun(session.id)
      threads.changed(session.id)
    }
    const messages = await hermes.messages(session.id)
    if (threads.isRemoved(session.id)) return
    if (platform !== "cron") threads.indexThread(session.id, messages)
    if (platform === "signal") return
    if (p.extra.interrupted === true) return
    const failed = p.extra.failed === true || p.extra.completed === false
    const last = messages.findLast(m => m.role === "assistant" && m.content?.trim())
    if (platform === "cron" && !failed && isSilent(last?.content ?? "")) return
    const summary = failed ? "The run stopped before it finished" : plainText(last?.content ?? "Finished").slice(0, 240)
    const run = threads.latestRun(session.id)
    const seconds = run ? now() - run.started_at : 0
    if (failed || platform === "cron" || seconds >= LONG_RUN_SECONDS) {
      insert.run(p.delivery_id, "worth_seeing", failed ? "failed" : "finished", session.id, session.source, titleOf(session), summary, null, now())
      bus.emit({ type: "inbox" })
    }
    await push.send({
      title: titleOf(session),
      body: summary,
      url: platform === "cron" ? "/inbox" : `/t/${session.id}`,
      tag: session.id,
      itemId: p.delivery_id,
    })
  }

  // One at a time, so a prompt's "settled" event never overtakes its "opened" event.
  let queue: Promise<void> = Promise.resolve()

  return {
    resolve,
    /** False when this idea was raised before, even if the user already dismissed it. */
    raiseIdea({ idea_id, title, summary, target, proposal, sources }: Idea): boolean {
      const added = db
        .prepare(
          `INSERT OR IGNORE INTO inbox (id, bucket, kind, session_id, platform, title, summary, idea, created_at)
           VALUES (?, 'worth_seeing', 'idea', '', 'idea', ?, ?, ?, ?)`,
        )
        .run(`idea:${idea_id}`, title, summary, JSON.stringify({ target, proposal, sources }), now()).changes > 0
      if (added) bus.emit({ type: "inbox" })
      return added
    },
    /** False when too much arrived in the last day. An agent can send it, and a prompt-injected one must not flood the inbox. */
    receiveFeedback({ text, from }: Feedback): boolean {
      const { count } = db.prepare("SELECT count(*) AS count FROM inbox WHERE kind = 'feedback' AND created_at > ?").get(now() - 86_400) as { count: number }
      if (count >= MAX_DAILY_FEEDBACK) return false
      const id = `feedback:${randomUUID()}`
      const title = from === "agent" ? "Feedback from an agent" : "Feedback"
      insert.run(id, "worth_seeing", "feedback", "", "feedback", title, text, null, now())
      bus.emit({ type: "inbox" })
      // The sender does not wait for the notification.
      push.send({ title, body: text.slice(0, 200), url: "/inbox", tag: id, itemId: id }).catch(err => console.error("push failed", (err as Error).message))
      return true
    },
    /** Asks the user to start a run. False when they have not dealt with an earlier request for the same spec. */
    suggestRun({ repo, slug, title }: { repo: string; slug: string; title: string }, why: string): boolean {
      const added = db
        .prepare(
          `INSERT INTO inbox (id, bucket, kind, session_id, platform, title, summary, created_at) VALUES (?, 'worth_seeing', 'run', '', 'runner', ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET title = excluded.title, summary = excluded.summary, created_at = excluded.created_at, resolved_at = NULL WHERE resolved_at IS NOT NULL`,
        )
        .run(suggestionId(repo, slug), `Run ${title}?`, why, now()).changes > 0
      if (added) bus.emit({ type: "inbox" })
      return added
    },
    /** Reports a run that ended, once. The user already knows about a run that they stopped. */
    async runEnded({ id, kind, title, outcome, reason, prUrl, issues }: Run) {
      if (!outcome || outcome === "stopped") return
      const finished = outcome === "finished"
      const done = kind === "issues" ? `Ready to run, with ${issues.length} issues.` : prUrl ? "Finished. The pull request is ready." : "Finished, but there is no pull request."
      const summary = (finished ? done : (reason ?? "The run stopped before it finished")).slice(0, 240)
      const itemId = `ended:${id}`
      if (!insert.run(itemId, "worth_seeing", finished || outcome === "question" ? "finished" : "failed", "", "runner", title, summary, null, now()).changes) return
      bus.emit({ type: "inbox" })
      await push.send({ title, body: summary, url: "/runs", tag: `spec-run:${id}`, itemId })
    },
    canDiscuss: (id: string) => Boolean(db.prepare("SELECT 1 FROM inbox WHERE id = ? AND kind IN ('idea', 'feedback')").get(id)),
    /** Ties an idea or feedback to the thread that discusses it, and closes it. */
    discuss(id: string, sessionId: string) {
      db.prepare("UPDATE inbox SET session_id = ? WHERE id = ?").run(sessionId, id)
      resolve(id)
    },
    /** Resolves when everything received so far is processed. */
    idle: () => queue,
    receive(raw: string): "accepted" | "duplicate" | "stale" | "invalid" {
      let payload: Payload
      try {
        payload = payloadSchema.parse(JSON.parse(raw))
      } catch {
        return "invalid"
      }
      const age = Math.abs(Date.now() - Date.parse(payload.timestamp)) / 1000
      if (!(age <= MAX_AGE_SECONDS)) return "stale"
      db.prepare("DELETE FROM deliveries WHERE received_at < ?").run(now() - 2 * MAX_AGE_SECONDS)
      const fresh = db.prepare("INSERT OR IGNORE INTO deliveries (id, received_at) VALUES (?, ?)").run(payload.delivery_id, now()).changes > 0
      if (!fresh) return "duplicate"
      queue = queue
        .then(async () => {
          if (payload.hook_event_name === "on_session_prompt") await promptOpened(payload)
          else if (payload.hook_event_name === "on_session_prompt_settled") {
            resolve(String(payload.extra.prompt_id ?? ""))
            threads.changed(payload.session_id)
          } else if (payload.hook_event_name === "on_session_end") await turnEnded(payload)
        })
        .catch(err => console.error("webhook failed", payload.hook_event_name, (err as Error).message))
      return "accepted"
    },
    list(): InboxItem[] {
      const rows = db
        .prepare("SELECT i.*, t.persona_id FROM inbox i LEFT JOIN threads t USING (session_id) ORDER BY i.resolved_at IS NOT NULL, i.created_at DESC LIMIT 100")
        .all() as Record<string, string | number | null>[]
      return rows.map(r => ({
        id: String(r.id),
        bucket: r.bucket as InboxItem["bucket"],
        kind: r.kind as InboxItem["kind"],
        sessionId: String(r.session_id),
        platform: String(r.platform),
        personaId: r.persona_id as string | null,
        title: String(r.title),
        summary: String(r.summary),
        prompt: r.prompt ? (JSON.parse(String(r.prompt)) as Prompt) : null,
        idea: r.idea ? (JSON.parse(String(r.idea)) as InboxItem["idea"]) : null,
        createdAt: Number(r.created_at),
        resolvedAt: r.resolved_at as number | null,
      }))
    },
    /** Closes prompts whose run is gone, in case a "settled" webhook was lost. */
    async reconcile() {
      const open = this.list().filter(i => i.bucket === "needs_you" && !i.resolvedAt && i.platform === "api_server")
      for (const item of open) {
        const run = await threads.activeRun(item.sessionId)
        if (!run?.prompts.some(p => p.prompt_id === item.id)) resolve(item.id)
      }
    },
  }
}

function answerData(prompt: Prompt, runId: string): Notification["answer"] {
  const actions: NonNullable<Notification["answer"]>["actions"] = []
  if (prompt.choices.includes("once") && isWholeCommand(prompt.command ?? "")) actions.push({ action: "once", title: "Allow once" })
  if (prompt.choices.includes("deny")) actions.push({ action: "deny", title: "Deny" })
  if (!actions.length || !Number.isInteger(prompt.execution_generation)) return undefined
  return { runId, promptId: prompt.prompt_id, generation: prompt.execution_generation, actions }
}

/** True when a notification shows every character of the command, and Hermes masked none of it. */
function isWholeCommand(command: string): boolean {
  // Printable ASCII only: other characters can be invisible, reorder the line or imitate another letter.
  return command.length <= MAX_NOTIFICATION_COMMAND && /^[ -~]*[!-~][ -~]*$/.test(command) && !/\*\*\*|\.\.\.|redacted/i.test(command)
}

export const cleanQuestion = (q: string) => q.replace(/\nReply "skip" to skip this question\.$/, "")

/** A job with nothing to report says so with a marker. As in Hermes, it counts alone on the first or last line, or as a [SILENT] prefix. */
function isSilent(reply: string): boolean {
  const lines = reply.trim().split("\n")
  return /^\W*\[SILENT\]/i.test(lines[0]) || [lines[0], lines.at(-1)!].some(l => /^\W*(SILENT|NO[_ ]REPLY)\W*$/i.test(l))
}

function plainText(markdown: string): string {
  return markdown
    .replace(/^MEDIA:.*$/gm, "")
    .replace(/[*_`#>|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}
