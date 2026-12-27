import { useCallback, useEffect, useRef } from "react"
import { Empty, ErrorNote, Page, SectionTitle } from "../components/Bits"
import { InboxCard } from "../components/InboxCard"
import type { InboxItem } from "../lib/api"
import { useInbox, useWhenVisible } from "../lib/hooks"
import { closeNotifications } from "../lib/push"

export function InboxPage() {
  const { data: items, error } = useInbox()
  const list = useRef<HTMLDivElement>(null)

  // Job results and prompts from other sources are read here. A thread's notification waits for its thread.
  const seen = useCallback(() => {
    if (items) void closeNotifications(n => n.url === "/inbox").catch(err => console.warn("close notifications failed", err))
  }, [items])
  useWhenVisible(seen)

  // Arrow keys step between decisions, unless focus is in a field or an open sheet.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
      if ((e.target as HTMLElement).closest("input, textarea, select, [role=dialog]")) return
      const cards = [...(list.current?.querySelectorAll<HTMLElement>("[data-item]") ?? [])]
      if (!cards.length) return
      const at = cards.findIndex(c => c.contains(document.activeElement))
      const next = at < 0 ? 0 : Math.min(Math.max(at + (e.key === "ArrowDown" ? 1 : -1), 0), cards.length - 1)
      cards[next].focus()
      e.preventDefault()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // A discussed idea and its finished thread are one piece of work, so the thread's entry carries the idea.
  const ideas = new Map(items?.filter(i => i.idea && i.sessionId).map(i => [i.sessionId, i.title]))
  const reported = new Set(items?.filter(i => !i.idea && i.sessionId).map(i => i.sessionId))
  const groups: [string, InboxItem[]][] = [
    ["Needs you", items?.filter(i => i.bucket === "needs_you" && !i.resolvedAt) ?? []],
    ["Worth seeing", items?.filter(i => i.bucket === "worth_seeing" && !i.resolvedAt) ?? []],
    ["Done", items?.filter(i => i.resolvedAt && !(i.idea && reported.has(i.sessionId))).slice(0, 20) ?? []],
  ]
  return (
    <Page title="Inbox">
      <ErrorNote error={error} />
      <div ref={list} className="grid grid-cols-1 gap-6">
        {groups.map(([title, group]) =>
          group.length ? (
            <section key={title}>
              <SectionTitle>{title}</SectionTitle>
              <div className="grid grid-cols-1 gap-2.5">
                {group.map(item => (
                  <div key={item.id} data-item tabIndex={-1} className="rounded-lg outline-focus focus:outline-2">
                    <InboxCard item={item} idea={item.idea ? undefined : ideas.get(item.sessionId)} />
                  </div>
                ))}
              </div>
            </section>
          ) : null,
        )}
      </div>
      {items?.length === 0 && <Empty>Nothing waiting</Empty>}
    </Page>
  )
}
