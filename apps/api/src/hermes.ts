import type { ToolCallRow, TranscriptRow } from "@thc/gen-ui/protocol"
import type { Config } from "./config"

export interface HermesSession {
  id: string
  source: string
  title: string | null
  model: string | null
  started_at: number
  last_active?: number
  ended_at: number | null
  end_reason: string | null
  message_count: number
  preview?: string
  parent_session_id: string | null
  pinned: boolean
  archived: boolean
  hidden: boolean
  is_internal_child: boolean
}

export interface Prompt {
  kind: "approval" | "clarify"
  prompt_id: string
  execution_generation: number
  command?: string
  description?: string
  question?: string
  choices: string[]
  multi_select?: boolean
}

export interface HermesRun {
  run_id: string
  status: string
  session_id?: string
  pending_controls?: Prompt[]
  /** Steer text that arrived after the run's last step, so the agent never read it. */
  pending_steer?: string
  error?: string
  /** Counts for this run alone, not the whole session. */
  usage?: { input_tokens: number; output_tokens: number }
}

interface HermesJob {
  id: string
  name: string
  prompt: string | null
  schedule_display: string
  enabled: boolean
  state: string
  next_run_at: string | null
  last_run_at: string | null
  last_error: string | null
  live_execution: unknown
}

export interface Job {
  id: string
  name: string
  prompt: string
  schedule: string
  status: "active" | "paused" | "finished"
  running: boolean
  nextRunAt: string | null
  lastRunAt: string | null
  lastError: string | null
}

export interface ModelProvider {
  slug: string
  name: string
  authenticated: boolean
  is_current: boolean
  models: string[]
}

export class HermesError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) {
    super(message)
  }
}

/** True when Hermes no longer has what the call asked for. */
export const isGone = (err: unknown) => err instanceof HermesError && err.status === 404

export const TERMINAL = new Set(["completed", "failed", "cancelled", "interrupted"])

export type Hermes = ReturnType<typeof createHermes>

export function createHermes(config: Pick<Config, "hermesUrl" | "hermesKey">) {
  async function raw(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers)
    headers.set("Authorization", `Bearer ${config.hermesKey}`)
    if (init.body) headers.set("Content-Type", "application/json")
    try {
      return await fetch(config.hermesUrl + path, { ...init, headers })
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") throw err
      throw new HermesError(502, "Hermes is not reachable", "hermes_unreachable")
    }
  }

  async function json<T>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    const res = await raw(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    })
    const data = (await res.json().catch(() => null)) as { error?: { message?: string; code?: string } | string } | null
    if (!res.ok) {
      const error = data?.error
      const message = typeof error === "string" ? error : error?.message
      throw new HermesError(res.status, message || `Hermes returned ${res.status}`, typeof error === "object" ? error?.code : undefined)
    }
    return data as T
  }

  const s = (id: string) => `/api/sessions/${encodeURIComponent(id)}`
  const r = (id: string) => `/v1/runs/${encodeURIComponent(id)}`

  const job = (id: string) => `/api/jobs/${encodeURIComponent(id)}`

  return {
    async jobs(): Promise<Job[]> {
      const { jobs } = await json<{ jobs: HermesJob[] }>("GET", "/api/jobs?include_disabled=true")
      return jobs.map(j => ({
        id: j.id,
        name: j.name,
        prompt: j.prompt ?? "",
        schedule: j.schedule_display,
        status: j.state === "paused" ? "paused" : j.enabled ? "active" : "finished",
        running: Boolean(j.live_execution),
        nextRunAt: j.next_run_at,
        lastRunAt: j.last_run_at,
        lastError: j.last_error,
      }))
    },
    updateJob: (id: string, body: { name?: string; schedule?: string; prompt?: string }) => json<unknown>("PATCH", job(id), body),
    jobAction: (id: string, action: "pause" | "resume" | "run") => json<unknown>("POST", `${job(id)}/${action}`),
    async healthy(): Promise<boolean> {
      try {
        return (await raw("/health", { signal: AbortSignal.timeout(2000) })).ok
      } catch {
        return false
      }
    },
    sessions: async (source: string, limit: number) =>
      (await json<{ data: HermesSession[] }>("GET", `/api/sessions?source=${encodeURIComponent(source)}&limit=${limit}`)).data,
    session: async (id: string) => (await json<{ session: HermesSession }>("GET", s(id))).session,
    createSession: async (body: { title?: string }) =>
      (await json<{ session: HermesSession }>("POST", "/api/sessions", body)).session,
    patchSession: async (id: string, body: { title?: string; pinned?: boolean; archived?: boolean }) =>
      (await json<{ session: HermesSession }>("PATCH", s(id), body)).session,
    deleteSession: (id: string) => json<unknown>("DELETE", s(id)),
    forkSession: async (id: string, title?: string) =>
      (await json<{ session: HermesSession }>("POST", `${s(id)}/fork`, title ? { title } : {})).session,
    setModel: (id: string, provider: string, model: string) => json<unknown>("POST", `${s(id)}/model`, { provider, model }),
    async messages(id: string): Promise<TranscriptRow[]> {
      const { data } = await json<{ data: (TranscriptRow & { content: unknown })[] }>("GET", `${s(id)}/messages`)
      // Drop reasoning, provider signatures and usage: large, and the client has no use for them.
      return data.map(m => ({
        id: m.id,
        role: m.role,
        content: textOf(m.content),
        tool_calls:
          m.tool_calls?.map((c: ToolCallRow) => ({
            id: c.id ?? c.call_id,
            function: { name: c.function.name, arguments: c.function.arguments },
          })) ?? null,
        tool_call_id: m.tool_call_id,
        tool_name: m.tool_name,
        timestamp: m.timestamp,
      }))
    },
    models: async () => (await json<{ providers: ModelProvider[]; model: string; provider: string }>("GET", "/api/model/options")),
    startRun: (body: { input: string; session_id: string; instructions: string }, idempotencyKey: string) =>
      json<{ run_id: string; status: string }>("POST", "/v1/runs", body, { "Idempotency-Key": idempotencyKey }),
    run: (id: string) => json<HermesRun>("GET", r(id)),
    events: (id: string, lastEventId: string | undefined, signal: AbortSignal) =>
      raw(`${r(id)}/events`, { signal, headers: lastEventId ? { "Last-Event-ID": lastEventId } : {} }),
    answer: (id: string, kind: "approval" | "clarify", promptId: string, generation: number, value: string) =>
      json<{ status: string }>("POST", `${r(id)}/${kind}`, {
        request_id: promptId,
        execution_generation: generation,
        [kind === "approval" ? "choice" : "answer"]: value,
      }),
    steer: (id: string, input: string) => json<{ accepted: boolean }>("POST", `${r(id)}/steer`, { input }),
    stop: (id: string) => json<{ status: string }>("POST", `${r(id)}/stop`, {}),
  }
}

export function textOf(content: unknown): string | null {
  if (content === null || content === undefined) return null
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return null
  return content
    .map(p => (p && typeof p === "object" && "text" in p ? String((p as { text: unknown }).text) : ""))
    .filter(Boolean)
    .join("\n")
}
