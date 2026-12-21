import { useEffect, useState } from "react"
import { Check, ChevronDown, ChevronUp } from "lucide-react"
import { Badge, Button } from "@thc/ui"
import type { InboxEntry, Persona } from "../types"

export function InboxView({
  entries,
  personas,
  onOpenThread,
  onResolve,
  onSaveNoteToMemory,
}: {
  entries: InboxEntry[]
  personas: Persona[]
  onOpenThread: (threadId: string) => void
  onResolve: (id: string) => void
  onSaveNoteToMemory: (note: string) => Promise<void>
}) {
  const needsYou = entries.filter(e => e.bucket === "needs_you")
  const worthSeeing = entries.filter(e => e.bucket === "worth_seeing")
  const allVisible = [...needsYou, ...worthSeeing]
  const [selectedId, setSelectedId] = useState(allVisible[0]?.id ?? "")
  const [note, setNote] = useState("")
  const [noteSaved, setNoteSaved] = useState(false)

  const selected = allVisible.find(e => e.id === selectedId) ?? allVisible[0]
  const personaMap = new Map(personas.map(p => [p.id, p]))

  // Keyboard stepping (↑ / ↓)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (!allVisible.length) return
      const idx = allVisible.findIndex(x => x.id === selected?.id)
      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault()
        setSelectedId(allVisible[(idx + 1) % allVisible.length].id)
      } else if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault()
        setSelectedId(allVisible[(idx - 1 + allVisible.length) % allVisible.length].id)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [allVisible, selected?.id])

  const saveNote = async () => {
    const cleaned = note.trim()
    if (!cleaned) return
    await onSaveNoteToMemory(cleaned)
    setNote("")
    setNoteSaved(true)
    setTimeout(() => setNoteSaved(false), 2500)
  }

  return (
    <div className="grid h-dvh min-w-0 flex-1 grid-cols-[320px_1fr] bg-[var(--bg)]">
      {/* Triage list */}
      <section className="flex flex-col border-r border-[var(--line)] bg-[var(--bg-subtle)]">
        <header className="flex h-13 items-center justify-between border-b border-[var(--line)] px-4">
          <strong className="text-sm text-[var(--fg-strong)]">Decision Inbox</strong>
          <span className="font-mono text-[11px] text-[var(--fg-faint)]">
            {needsYou.length} needs you
          </span>
        </header>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-3">
          {needsYou.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between px-2">
                <span className="text-[10.5px] font-bold tracking-[0.07em] text-[var(--need)] uppercase">
                  Needs you
                </span>
                <span className="font-mono text-[11px] font-semibold text-[var(--need)]">
                  {needsYou.length}
                </span>
              </div>
              {needsYou.map(item => (
                <InboxRow
                  key={item.id}
                  item={item}
                  persona={personaMap.get(item.personaId)}
                  active={selected?.id === item.id}
                  onClick={() => setSelectedId(item.id)}
                />
              ))}
            </div>
          )}

          {worthSeeing.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between px-2">
                <span className="text-[10.5px] font-bold tracking-[0.07em] text-[var(--fg-faint)] uppercase">
                  Worth seeing
                </span>
                <span className="font-mono text-[11px] text-[var(--fg-faint)]">
                  {worthSeeing.length}
                </span>
              </div>
              {worthSeeing.map(item => (
                <InboxRow
                  key={item.id}
                  item={item}
                  persona={personaMap.get(item.personaId)}
                  active={selected?.id === item.id}
                  onClick={() => setSelectedId(item.id)}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Detail pane */}
      <main className="flex flex-col bg-[var(--bg)]">
        {selected ? (
          <>
            <header className="flex h-13 items-center justify-between border-b border-[var(--line)] px-6">
              <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.06em] text-[var(--fg-faint)] uppercase">
                <span>Inbox</span>
                <span>/</span>
                <span className="text-[var(--fg-strong)]">{selected.title}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="icon"
                  variant="outline"
                  title="Previous (↑)"
                  onClick={() => {
                    const idx = allVisible.findIndex(x => x.id === selected.id)
                    setSelectedId(allVisible[(idx - 1 + allVisible.length) % allVisible.length].id)
                  }}
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  title="Next (↓)"
                  onClick={() => {
                    const idx = allVisible.findIndex(x => x.id === selected.id)
                    setSelectedId(allVisible[(idx + 1) % allVisible.length].id)
                  }}
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </Button>
                <Button size="icon" variant="outline" title="Resolve" onClick={() => onResolve(selected.id)}>
                  <Check className="h-3.5 w-3.5" />
                </Button>
              </div>
            </header>

            <div className="flex flex-1 flex-col gap-5 p-7 max-w-2xl">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl font-bold tracking-tight text-[var(--fg-strong)]">
                    {selected.title}
                  </h2>
                  {selected.bucket === "needs_you" && (
                    <Badge tone="need" dot>
                      Needs you
                    </Badge>
                  )}
                </div>
                <div className="mt-1.5 flex items-center gap-2 text-xs text-[var(--fg-dim)]">
                  <span>{selected.source}</span>
                  <span>·</span>
                  <span className="font-mono">{selected.timestamp}</span>
                </div>
              </div>

              <div className="rounded-[14px] border border-[var(--line-strong)] bg-[var(--card)] p-4 shadow-[var(--sh-card)]">
                <div className="text-[13.5px] text-[var(--fg)]">{selected.summary}</div>
                <div className="mt-4 flex justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => onResolve(selected.id)}>
                    Resolve
                  </Button>
                  {selected.threadId && (
                    <Button size="sm" variant="primary" onClick={() => onOpenThread(selected.threadId!)}>
                      Open thread
                    </Button>
                  )}
                </div>
              </div>

              {/* Inline note -> USER.md */}
              <div className="flex flex-col gap-2 rounded-[12px] border border-dashed border-[var(--line-strong)] bg-[var(--bg-subtle)] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-bold tracking-[0.07em] text-[var(--brand-text)] uppercase">
                    Your note · saves to USER.md
                  </span>
                  {noteSaved && <Badge tone="success">Saved</Badge>}
                </div>
                <div className="flex gap-2">
                  <input
                    value={note}
                    onChange={e => setNote(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter") saveNote()
                    }}
                    placeholder="Add a durable preference for next time…"
                    className="h-8 flex-1 rounded-[8px] border border-[var(--line-strong)] bg-[var(--card)] px-2.5 text-xs text-[var(--fg-strong)] placeholder:text-[var(--fg-faint)] focus:outline-none focus:border-[var(--focus)]"
                  />
                  <Button size="sm" variant="outline" onClick={saveNote} disabled={!note.trim()}>
                    Save
                  </Button>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="grid flex-1 place-items-center text-sm text-[var(--fg-faint)]">
            Inbox clear.
          </div>
        )}
      </main>
    </div>
  )
}

function InboxRow({
  item,
  persona,
  active,
  onClick,
}: {
  item: InboxEntry
  persona?: Persona
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full cursor-pointer items-start gap-2.5 rounded-[10px] border p-2.5 text-left transition-colors duration-120 ${
        active
          ? "border-[var(--line-strong)] bg-[var(--card)] shadow-[var(--sh-card)]"
          : "border-transparent hover:bg-[var(--card)]/60"
      }`}
    >
      {persona && (
        <img
          src={persona.avatar}
          alt={persona.name}
          className="mt-0.5 h-7 w-7 rounded-full border border-[var(--line-strong)] object-cover"
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {item.bucket === "needs_you" && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--need)]" />}
          <span className="truncate text-[12.5px] font-semibold text-[var(--fg-strong)]">
            {item.title}
          </span>
        </div>
        <div className="mt-0.5 truncate text-[11.5px] text-[var(--fg-dim)]">{item.summary}</div>
        <div className="mt-1 flex items-center justify-between text-[10.5px] text-[var(--fg-faint)]">
          <span>{item.source}</span>
          <span className="font-mono">{item.timestamp}</span>
        </div>
      </div>
    </button>
  )
}
