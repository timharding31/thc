import { useQuery, useQueryClient } from "@tanstack/react-query"
import { CANVAS_TOOL, RENDER_TOOL } from "@thc/gen-ui/protocol"
import { useCallback, useEffect, useMemo, useReducer, useState, useSyncExternalStore } from "react"
import { api, type ActiveRun } from "./api"
import { reduceLive, startLive, type LiveRun, type RunEvent } from "./transcript"

export const keys = {
  bootstrap: ["bootstrap"] as const,
  persona: (id: string) => ["persona", id] as const,
  threads: ["threads"] as const,
  // Under "threads", so that a change to any thread also refreshes the search results.
  search: (query: string) => ["threads", "search", query] as const,
  archived: ["threads", "archived"] as const,
  thread: (id: string) => ["thread", id] as const,
  suggestions: (id: string, afterId: number) => ["suggestions", id, afterId] as const,
  inbox: ["inbox"] as const,
  jobs: ["jobs"] as const,
  runs: ["runs"] as const,
  specs: ["specs"] as const,
  memory: ["memory"] as const,
  models: ["models"] as const,
}

export const useBootstrap = () => useQuery({ queryKey: keys.bootstrap, queryFn: api.bootstrap, staleTime: 60_000 })
export const useThreads = () => useQuery({ queryKey: keys.threads, queryFn: api.threads })
export const useInbox = () => useQuery({ queryKey: keys.inbox, queryFn: api.inbox })

const SEARCH_DEBOUNCE_MS = 200

/** Searches the text of all threads once typing pauses. `hits` always belong to the current query. */
export function useSearch(input: string) {
  const query = input.trim()
  const [settled, setSettled] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setSettled(query), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query])
  const current = query !== "" && settled === query
  const { data, error, isPending } = useQuery({
    queryKey: keys.search(query),
    queryFn: ({ signal }) => api.search(query, signal),
    enabled: current,
  })
  return { hits: (current && data) || [], error: current ? error : null, pending: query !== "" && isPending }
}

export function usePersona(id: string | null | undefined) {
  const { data } = useBootstrap()
  return data?.personas.find(p => p.id === id) ?? data?.personas[0]
}

/** Starts loading a thread when a finger or pointer goes down on its link, before the click lands. */
export function usePrefetchThread() {
  const client = useQueryClient()
  return (id: string) => void client.prefetchQuery({ queryKey: keys.thread(id), queryFn: () => api.thread(id) })
}

/** One stream says which data went stale. After a reconnect everything is, because events were missed. */
export function useAppEvents() {
  const client = useQueryClient()
  useEffect(() => {
    const source = new EventSource("/api/events")
    source.addEventListener("ready", () => void client.invalidateQueries())
    source.onmessage = message => {
      const event = JSON.parse(message.data as string) as { type: "threads" | "inbox" | "bootstrap" } | { type: "thread"; sessionId: string }
      void client.invalidateQueries({ queryKey: event.type === "thread" ? keys.thread(event.sessionId) : keys[event.type] })
    }
    return () => source.close()
  }, [client])
}

/** Runs `fn` while the user can see the page: now, and each time they come back to it. */
export function useWhenVisible(fn: () => void) {
  useEffect(() => {
    const run = () => {
      if (!document.hidden) fn()
    }
    run()
    document.addEventListener("visibilitychange", run)
    // A visible window in the background still gets notifications, and only focus says that the user is back.
    window.addEventListener("focus", run)
    return () => {
      document.removeEventListener("visibilitychange", run)
      window.removeEventListener("focus", run)
    }
  }, [fn])
}

type LiveAction = { reset: string } | { event: RunEvent }

/** Follows a run. Hermes replays it from the start, so opening a thread mid-run shows all of it. */
export function useLiveRun(threadId: string, run: ActiveRun | null | undefined): LiveRun | null {
  const client = useQueryClient()
  const runId = run?.runId ?? null
  const [state, dispatch] = useReducer(
    (s: { runId: string; live: LiveRun } | null, a: LiveAction) =>
      "reset" in a ? { runId: a.reset, live: startLive(a.reset) } : s && { ...s, live: reduceLive(s.live, a.event) },
    null,
  )

  useEffect(() => {
    if (!runId) return
    dispatch({ reset: runId })
    const refresh = () => void client.invalidateQueries({ queryKey: keys.thread(threadId) })
    const source = new EventSource(`/api/runs/${runId}/events`)
    source.onmessage = message => {
      const event = JSON.parse(message.data as string) as RunEvent
      dispatch({ event })
      if (/^run\.(completed|failed|cancelled|interrupted)$/.test(event.event)) {
        source.close()
        refresh()
      } else if (/^(clarify|approval)\./.test(event.event) || (event.event === "tool.completed" && (event.tool === RENDER_TOOL || event.tool === CANVAS_TOOL))) {
        // Cards and prompts are read from the saved transcript. Other tools draw from the stream alone.
        refresh()
      }
    }
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) refresh()
    }
    return () => source.close()
  }, [runId, threadId, client])

  return state && state.runId === runId ? state.live : null
}

export function useStored<T>(key: string, initial: T): [T, (next: T) => void] {
  const raw = useSyncExternalStore(subscribeStorage, () => localStorage.getItem(key))
  const value = useMemo(() => {
    if (raw === null) return initial
    try {
      return JSON.parse(raw) as T
    } catch {
      return initial
    }
    // `initial` is only a fallback. A new literal each render must not matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw])
  const set = useCallback((next: T) => {
    if (Array.isArray(next) && !next.length) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(next))
    window.dispatchEvent(new Event("thc:storage"))
  }, [key])
  return [value, set]
}

function subscribeStorage(fn: () => void) {
  window.addEventListener("storage", fn)
  window.addEventListener("thc:storage", fn)
  return () => {
    window.removeEventListener("storage", fn)
    window.removeEventListener("thc:storage", fn)
  }
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    fn => {
      const list = matchMedia(query)
      list.addEventListener("change", fn)
      return () => list.removeEventListener("change", fn)
    },
    () => matchMedia(query).matches,
  )
}

/** Re-renders each minute so relative times stay right. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now() / 1000)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() / 1000), 60_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

export function timeAgo(at: number, now: number): string {
  const s = Math.max(0, now - at)
  if (s < 60) return "now"
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86_400) return `${Math.floor(s / 3600)}h`
  if (s < 604_800) return `${Math.floor(s / 86_400)}d`
  return new Date(at * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" })
}
