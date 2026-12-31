import type { Look } from "@thc/gen-ui/look"
import type { TranscriptRow } from "@thc/gen-ui/protocol"
import type { Run, SpecList } from "@thc/runner/types"

export interface Persona {
  id: string
  name: string
  role: string
  look: Look
  defaultAssumptions: string[]
  starters: string[]
}

/** The parts of an agent that the user edits. */
export interface PersonaEdit extends Omit<Persona, "id"> {
  systemPrompt: string
}

export interface Thread {
  id: string
  title: string
  preview: string
  personaId: string
  model: string | null
  source: "app" | "signal"
  updatedAt: number
  running: boolean
  unread: boolean
  pinned: boolean
  archived: boolean
  parentId: string | null
}

export interface SearchHit {
  id: string
  title: string
  personaId: string
  /** Raw transcript text. Never render it as HTML. */
  snippet: string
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

export interface ActiveRun {
  runId: string
  input: string
  startedAt: number
  status: string
  prompts: Prompt[]
}

export interface FinishedRun {
  input: string
  startedAt: number
  inputTokens: number | null
  outputTokens: number | null
}

export interface ThreadDetail {
  thread: Thread
  messages: TranscriptRow[]
  activeRun: ActiveRun | null
  runs: FinishedRun[]
}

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
  idea: { target: string; proposal: string; sources: { url: string; title: string }[] } | null
  createdAt: number
  resolvedAt: number | null
  runId: string | null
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
export type JobPatch = Partial<Pick<Job, "name" | "schedule" | "prompt">>

export interface CanvasRef {
  sessionId: string
  canvasId: string
  title: string
  updatedAt: number
}

export type MemoryTarget = "user" | "memory"
export interface MemoryDoc {
  target: MemoryTarget
  entries: string[]
  chars: number
  limit: number
  version: string
}

export interface Models {
  current: { provider: string; model: string }
  providers: { slug: string; name: string; models: string[] }[]
}

export interface ContextMessage {
  role: "user" | "assistant"
  text: string
}

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method,
      signal,
      headers: { "X-THC": "1", ...(body === undefined || body instanceof FormData ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
    })
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw err
    throw new ApiError(0, "Can't reach lab. Check that Tailscale is on.")
  }
  const data = (await res.json().catch(() => null)) as { error?: string } | null
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`)
  return data as T
}

const t = (id: string) => `/threads/${encodeURIComponent(id)}`

export const api = {
  bootstrap: () => request<{ personas: Persona[]; pushKey: string; hermesReachable: boolean; uploads: boolean; complete: boolean; runs: boolean; feedback: boolean }>("GET", "/bootstrap"),
  persona: (id: string) => request<PersonaEdit>("GET", `/personas/${encodeURIComponent(id)}`),
  createPersona: (edit: PersonaEdit) => request<{ id: string }>("POST", "/personas", edit),
  updatePersona: (id: string, edit: PersonaEdit) => request("PUT", `/personas/${encodeURIComponent(id)}`, edit),
  deletePersona: (id: string) => request("DELETE", `/personas/${encodeURIComponent(id)}`),
  complete: async (body: { text: string; context: ContextMessage[]; personaId?: string }, signal?: AbortSignal) =>
    (await request<{ completion: string }>("POST", "/complete", body, signal)).completion,
  suggestions: async (id: string) => (await request<{ suggestions: string[] }>("GET", `${t(id)}/suggestions`)).suggestions,
  models: () => request<Models>("GET", "/models"),
  canvases: async () => (await request<{ canvases: CanvasRef[] }>("GET", "/canvases")).canvases,
  threads: async () => (await request<{ threads: Thread[] }>("GET", "/threads")).threads,
  archivedThreads: async () => (await request<{ threads: Thread[] }>("GET", "/threads/archived")).threads,
  search: async (query: string, signal?: AbortSignal) =>
    (await request<{ hits: SearchHit[] }>("GET", `/search?q=${encodeURIComponent(query)}`, undefined, signal)).hits,
  thread: (id: string) => request<ThreadDetail>("GET", t(id)),
  createThread: async (personaId: string) => (await request<{ thread: Thread }>("POST", "/threads", { personaId })).thread,
  forkThread: async (id: string) => (await request<{ thread: Thread }>("POST", `${t(id)}/fork`)).thread,
  updateThread: (id: string, patch: { title?: string; pinned?: boolean; archived?: boolean }) => request("PATCH", t(id), patch),
  deleteThread: (id: string) => request("DELETE", t(id)),
  setModel: (id: string, provider: string, model: string) => request("PUT", `${t(id)}/model`, { provider, model }),
  seen: (id: string) => request("POST", `${t(id)}/seen`),
  send: (id: string, text: string, clientId: string, canvasId?: string) => request<{ runId: string }>("POST", `${t(id)}/messages`, { text, clientId, canvasId }),
  upload: (file: File) => {
    const form = new FormData()
    form.set("file", file)
    return request<{ path: string }>("POST", "/uploads", form)
  },
  answer: (runId: string, prompt: Prompt, value: string) =>
    request("POST", `/runs/${runId}/answer`, {
      kind: prompt.kind,
      promptId: prompt.prompt_id,
      generation: prompt.execution_generation,
      value,
    }),
  steer: (runId: string, text: string) => request("POST", `/runs/${runId}/steer`, { text }),
  stop: (runId: string) => request("POST", `/runs/${runId}/stop`),
  inbox: async () => (await request<{ items: InboxItem[] }>("GET", "/inbox")).items,
  discuss: async (id: string, personaId: string) =>
    (await request<{ thread: Thread }>("POST", `/inbox/${encodeURIComponent(id)}/discuss`, { personaId })).thread,
  resolveInbox: (id: string) => request("POST", `/inbox/${encodeURIComponent(id)}/resolve`),
  sendFeedback: (text: string) => request("POST", "/feedback", { text }),
  jobs: async () => (await request<{ jobs: Job[] }>("GET", "/jobs")).jobs,
  updateJob: (id: string, patch: JobPatch) => request("PATCH", `/jobs/${encodeURIComponent(id)}`, patch),
  jobAction: (id: string, action: "pause" | "resume" | "run") => request("POST", `/jobs/${encodeURIComponent(id)}/${action}`),
  specs: () => request<SpecList>("GET", "/specs"),
  specRuns: async () => (await request<{ runs: Run[] }>("GET", "/specs/runs")).runs,
  startSpec: (body: { repo: string; slug: string; sha: string; maxCost: number }) => request("POST", "/specs/start", body),
  writeIssues: (body: { repo: string; slug: string; sha: string; maxCost: number; note: string; issueId?: string }) => request("POST", "/specs/issues", body),
  archiveSpecs: (body: { repo: string; slugs: string[] }) => request("POST", "/specs/archive", body),
  dismissRun: (id: string) => request("POST", "/specs/dismiss", { id }),
  stopSpec: (id: string) => request("POST", "/specs/stop", { id }),
  commentSpec: (body: { id: string; issueId: string; text: string }) => request("POST", "/specs/comment", body),
  memory: (target: MemoryTarget) => request<MemoryDoc>("GET", `/memory/${target}`),
  saveMemory: (target: MemoryTarget, entries: string[], version: string) => request<MemoryDoc>("PUT", `/memory/${target}`, { entries, version }),
  subscribe: (sub: PushSubscriptionJSON) => request("POST", "/push/subscribe", sub),
  unsubscribe: (endpoint: string) => request("POST", "/push/unsubscribe", { endpoint }),
  testPush: () => request<{ sent: number }>("POST", "/push/test"),
}
