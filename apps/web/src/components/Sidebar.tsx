import { Inbox, Brain, Plus, Palette } from "lucide-react"
import { Button, THEMES, type ThemeId } from "@thc/ui"
import type { Persona, PersonaId, Thread } from "../types"

export type NavMode = "thread" | "inbox" | "memory"

export function Sidebar({
  navMode,
  onNavMode,
  personas,
  activePersonaId,
  onSelectPersona,
  threads,
  activeThreadId,
  onSelectThread,
  onNewThread,
  needsYouCount,
  theme,
  onThemeChange,
  hermesReachable,
}: {
  navMode: NavMode
  onNavMode: (mode: NavMode) => void
  personas: Persona[]
  activePersonaId: PersonaId
  onSelectPersona: (id: PersonaId) => void
  threads: Thread[]
  activeThreadId: string
  onSelectThread: (id: string) => void
  onNewThread: (personaId: PersonaId) => void
  needsYouCount: number
  theme: ThemeId
  onThemeChange: (theme: ThemeId) => void
  hermesReachable: boolean
}) {
  return (
    <aside className="flex h-dvh w-60 shrink-0 flex-col border-r border-[var(--line)] bg-[var(--bg-subtle)] px-3 py-4">
      <div className="mb-4 flex items-center justify-between px-1">
        <div className="flex items-center gap-2.5">
          <img
            src="/avatars/hermes-blue.jpg"
            alt="THC"
            className="h-7 w-7 rounded-full border border-[var(--line-strong)] object-cover"
          />
          <span className="text-sm font-bold tracking-tight text-[var(--fg-strong)]">THC</span>
        </div>
        <Button size="icon" variant="outline" title="New thread" onClick={() => onNewThread(activePersonaId)}>
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Top-level Decision Inbox tab */}
      <div className="mb-4 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => onNavMode("inbox")}
          className={`flex h-8.5 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-[13px] font-medium transition-colors duration-120 ${
            navMode === "inbox"
              ? "border border-[var(--line)] bg-[var(--card)] font-semibold text-[var(--fg-strong)] shadow-[var(--sh-card)]"
              : "text-[var(--fg-dim)] hover:bg-[var(--wash)] hover:text-[var(--fg-strong)]"
          }`}
        >
          <Inbox className="h-4 w-4 shrink-0" />
          <span>Inbox</span>
          {needsYouCount > 0 && (
            <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--need-bg)] px-1.5 font-mono text-[11px] font-semibold text-[var(--need)]">
              {needsYouCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavMode("memory")}
          className={`flex h-8.5 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-[13px] font-medium transition-colors duration-120 ${
            navMode === "memory"
              ? "border border-[var(--line)] bg-[var(--card)] font-semibold text-[var(--fg-strong)] shadow-[var(--sh-card)]"
              : "text-[var(--fg-dim)] hover:bg-[var(--wash)] hover:text-[var(--fg-strong)]"
          }`}
        >
          <Brain className="h-4 w-4 shrink-0" />
          <span>Memory &amp; Profiles</span>
        </button>
      </div>

      {/* Beaujolais specialist agents */}
      <div className="mb-4 flex flex-col gap-1">
        <div className="px-2 pb-1 text-[10.5px] font-bold tracking-[0.07em] text-[var(--fg-faint)] uppercase">
          Agents
        </div>
        {personas.map(p => {
          const active = navMode === "thread" && activePersonaId === p.id
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPersona(p.id)}
              className={`flex h-8.5 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-[13px] font-medium transition-colors duration-120 ${
                active
                  ? "border border-[var(--line)] bg-[var(--card)] font-semibold text-[var(--fg-strong)] shadow-[var(--sh-card)]"
                  : "text-[var(--fg-dim)] hover:bg-[var(--wash)] hover:text-[var(--fg-strong)]"
              }`}
            >
              <img
                src={p.avatar}
                alt={p.name}
                className="h-5.5 w-5.5 rounded-full border border-[var(--line-strong)] object-cover"
              />
              <span>{p.name}</span>
            </button>
          )
        })}
      </div>

      {/* Threads */}
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        <div className="px-2 pb-1 text-[10.5px] font-bold tracking-[0.07em] text-[var(--fg-faint)] uppercase">
          Threads
        </div>
        {threads.map(t => {
          const active = navMode === "thread" && activeThreadId === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                onSelectThread(t.id)
                onNavMode("thread")
              }}
              className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-[12.5px] transition-colors duration-120 ${
                active
                  ? "border border-[var(--line)] bg-[var(--card)] font-semibold text-[var(--fg-strong)]"
                  : "text-[var(--fg-dim)] hover:bg-[var(--wash)] hover:text-[var(--fg-strong)]"
              }`}
            >
              <span className="truncate">{t.title}</span>
              <span className="shrink-0 font-mono text-[10.5px] text-[var(--fg-faint)]">
                {t.updatedAt}
              </span>
            </button>
          )
        })}
      </div>

      {/* Theme & connection footer */}
      <div className="mt-3 flex flex-col gap-2 border-t border-[var(--line)] pt-3">
        <div className="flex items-center gap-2 px-1">
          <Palette className="h-3.5 w-3.5 text-[var(--fg-faint)]" />
          <select
            aria-label="Theme"
            value={theme}
            onChange={e => onThemeChange(e.target.value as ThemeId)}
            className="h-7 flex-1 cursor-pointer rounded-[7px] border border-[var(--line-strong)] bg-[var(--card)] px-2 text-xs font-medium text-[var(--fg-strong)] focus-visible:outline-2 focus-visible:outline-[var(--focus)]"
          >
            {THEMES.map(t => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center justify-between px-1 font-mono text-[10.5px] text-[var(--fg-faint)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                hermesReachable ? "bg-[var(--success)]" : "bg-[var(--warning)]"
              }`}
            />
            {hermesReachable ? "lab · live" : "local preview"}
          </span>
          <span>v0.1</span>
        </div>
      </div>
    </aside>
  )
}
