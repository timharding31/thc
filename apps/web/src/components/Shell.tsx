import { Pressable } from "@thc/ui"
import { Brain, CalendarClock, Home, Inbox, ListChecks, Pin, Search, Settings, type LucideIcon } from "lucide-react"
import { useEffect, useState } from "react"
import { NavLink, Outlet, useLocation, useMatch } from "react-router"
import type { Thread } from "../lib/api"
import { useBootstrap, useInbox, usePrefetchThread, useThreads } from "../lib/hooks"
import { closeNotifications } from "../lib/push"
import { Avatar } from "./Bits"
import "./tabs.css"

const NAV: { to: string; label: string; icon: LucideIcon }[] = [
  { to: "/", label: "Home", icon: Home },
  { to: "/inbox", label: "Inbox", icon: Inbox },
  { to: "/jobs", label: "Jobs", icon: CalendarClock },
  { to: "/runs", label: "Runs", icon: ListChecks },
  { to: "/memory", label: "Memory", icon: Brain },
  { to: "/settings", label: "Settings", icon: Settings },
]

function useNav() {
  const runs = useBootstrap().data?.runs
  return runs ? NAV : NAV.filter(n => n.to !== "/runs")
}

function useNeedsYou() {
  return useInbox().data?.filter(i => i.bucket === "needs_you" && !i.resolvedAt).length ?? 0
}

export function ThreadStatus({ thread }: { thread: Thread }) {
  if (thread.running) return <span className="size-2 shrink-0 animate-pulse rounded-full bg-brand"><span className="sr-only">Running</span></span>
  if (thread.unread) return <span className="size-2 shrink-0 rounded-full bg-need"><span className="sr-only">Unread</span></span>
  if (thread.pinned) return <Pin aria-label="Pinned" className="size-3.5 shrink-0 text-faint" />
  return null
}

function Sidebar({ onSearch }: { onSearch: () => void }) {
  const nav = useNav()
  const needs = useNeedsYou()
  const { data: threads } = useThreads()
  const prefetch = usePrefetchThread()
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-subtle md:flex">
      <nav className="grid gap-0.5 p-2.5">
        {nav.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium outline-focus focus-visible:outline-2 ${isActive ? "bg-wash-strong text-strong" : "text-dim hover:bg-wash hover:text-strong"}`
            }
          >
            <Icon className="size-4" />
            <span className="flex-1">{label}</span>
            {to === "/inbox" && needs > 0 && <span className="rounded-full bg-need-bg px-1.5 text-xs font-semibold text-need tabular-nums">{needs}</span>}
          </NavLink>
        ))}
        <Pressable onClick={onSearch} className="flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium text-dim hover:bg-wash hover:text-strong">
          <Search className="size-4" />
          <span className="flex-1">Search</span>
          <kbd className="font-mono text-2xs text-faint">⌘K</kbd>
        </Pressable>
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-line p-2.5">
        {threads?.map(t => (
          <NavLink
            key={t.id}
            to={`/t/${t.id}`}
            onPointerDown={() => prefetch(t.id)}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm outline-focus focus-visible:outline-2 ${isActive ? "bg-wash-strong text-strong" : "text-fg hover:bg-wash"}`
            }
          >
            <Avatar personaId={t.personaId} className="size-5" />
            <span className={`min-w-0 flex-1 truncate ${t.unread ? "font-semibold text-strong" : ""}`}>{t.title}</span>
            <ThreadStatus thread={t} />
          </NavLink>
        ))}
      </div>
    </aside>
  )
}

function Tabs() {
  const nav = useNav()
  const needs = useNeedsYou()
  const { pathname } = useLocation()
  const at = nav.findIndex(n => n.to === pathname)
  const [tap, setTap] = useState({ to: "", count: 0 })
  return (
    <nav className="relative flex shrink-0 border-t border-line bg-subtle pb-safe md:hidden">
      {at >= 0 && (
        <span aria-hidden style={{ translate: `${at * 100}%` }} className={`absolute top-1 left-0 h-12 px-1 ${nav.length === 6 ? "w-1/6" : "w-1/5"} transition-transform duration-300 ease-snappy`}>
          <span className="block size-full rounded-xl bg-wash-strong" />
        </span>
      )}
      {nav.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          onClick={() => setTap(t => ({ to, count: t.count + 1 }))}
          className={({ isActive }) => `group relative flex h-14 flex-1 flex-col items-center justify-center gap-1 text-2xs font-medium ${isActive ? "text-brand-text" : "text-dim"}`}
        >
          <span className="relative transition-transform duration-120 ease-snappy group-active:scale-80">
            {/* A new key restarts the icon's move on every tap. */}
            <Icon key={tap.to === to ? tap.count : 0} data-tapped={tap.to === to || undefined} className="size-5 overflow-visible" />
            {to === "/inbox" && needs > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-need px-1 text-center text-3xs leading-4 font-bold text-bg">{needs}</span>
            )}
          </span>
          {label}
        </NavLink>
      ))}
    </nav>
  )
}

export function Shell({ onSearch }: { onSearch: () => void }) {
  const inThread = useMatch("/t/:id")
  const { data: items } = useInbox()

  // An answered prompt or a finished inbox entry needs no notification, on whichever page or device it was handled.
  useEffect(() => {
    const done = new Set(items?.filter(i => i.resolvedAt).map(i => i.id))
    if (done.size) void closeNotifications(n => n.itemId !== undefined && done.has(n.itemId)).catch(err => console.warn("close notifications failed", err))
  }, [items])

  // Not h-dvh: in the installed Android app, Chrome counts the status bar in it, which hides the bottom of the page.
  return (
    <div className="flex h-full">
      <Sidebar onSearch={onSearch} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1">
          <Outlet />
        </div>
        {!inThread && <Tabs />}
      </div>
    </div>
  )
}
