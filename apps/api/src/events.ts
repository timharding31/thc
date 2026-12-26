/** In-process fan-out telling open clients which data went stale. */
export type AppEvent = { type: "threads" } | { type: "inbox" } | { type: "bootstrap" } | { type: "thread"; sessionId: string }

export class EventBus {
  private listeners = new Set<(e: AppEvent) => void>()

  subscribe(fn: (e: AppEvent) => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  emit(event: AppEvent) {
    for (const fn of this.listeners) fn(event)
  }
}
