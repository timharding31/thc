import { useEffect, useState } from "react"
import { ThemeRoot, type ThemeId } from "@thc/ui"
import { Sidebar, type NavMode } from "./components/Sidebar"
import { ThreadView } from "./components/ThreadView"
import { CanvasPane } from "./components/CanvasPane"
import { InboxView } from "./components/InboxView"
import { MemoryView } from "./components/MemoryView"
import { DEFAULT_PERSONAS, INITIAL_INBOX, INITIAL_THREADS } from "./seed"
import type { InboxEntry, Persona, PersonaId, Thread } from "./types"

export function App() {
  const params = new URLSearchParams(window.location.search)
  const initialTheme = (params.get("theme") as ThemeId) || "tokyo-night"
  const initialNav = (params.get("nav") as NavMode) || "thread"

  const [theme, setTheme] = useState<ThemeId>(initialTheme)
  const [navMode, setNavMode] = useState<NavMode>(initialNav)
  const [personas, setPersonas] = useState<Persona[]>(DEFAULT_PERSONAS)
  const [threads, setThreads] = useState<Thread[]>(INITIAL_THREADS)
  const [activeThreadId, setActiveThreadId] = useState<string>(INITIAL_THREADS[0].id)
  const [showCanvas, setShowCanvas] = useState(true)
  const [inbox, setInbox] = useState<InboxEntry[]>(INITIAL_INBOX)
  const [hermesReachable, setHermesReachable] = useState(false)

  useEffect(() => {
    fetch("/api/health")
      .then(r => r.json())
      .then(d => setHermesReachable(Boolean(d.hermesReachable)))
      .catch(() => setHermesReachable(false))

    fetch("/api/personas")
      .then(r => r.json())
      .then(d => {
        if (Array.isArray(d.personas) && d.personas.length) setPersonas(d.personas as Persona[])
      })
      .catch(() => {})
  }, [])

  const activeThread = threads.find(t => t.id === activeThreadId) ?? threads[0]
  const activePersona = personas.find(p => p.id === activeThread.personaId) ?? personas[0]
  const needsYouCount = inbox.filter(i => i.bucket === "needs_you").length

  const selectPersona = (id: PersonaId) => {
    const existing = threads.find(t => t.personaId === id)
    if (existing) {
      setActiveThreadId(existing.id)
      setNavMode("thread")
      return
    }
    createThread(id)
  }

  const createThread = (personaId: PersonaId) => {
    const p = personas.find(x => x.id === personaId) ?? personas[0]
    const id = `thr_${Date.now()}`
    const next: Thread = {
      id,
      personaId,
      title: `New ${p.name} thread`,
      model: p.defaultModel,
      updatedAt: "now",
      messages: [],
    }
    setThreads(prev => [next, ...prev])
    setActiveThreadId(id)
    setNavMode("thread")
  }

  const forkThread = () => {
    const id = `thr_fork_${Date.now()}`
    const forked: Thread = {
      ...activeThread,
      id,
      title: `${activeThread.title} (fork)`,
      forkedFrom: activeThread.id,
      updatedAt: "now",
      messages: activeThread.messages.map(m => ({ ...m })),
    }
    setThreads(prev => [forked, ...prev])
    setActiveThreadId(id)
  }

  const toggleCanvasSwap = (rowId: string) => {
    setThreads(prev =>
      prev.map(t => {
        if (t.id !== activeThread.id || !t.canvas) return t
        return {
          ...t,
          canvas: {
            ...t.canvas,
            rows: t.canvas.rows.map(r => {
              if (r.id !== rowId) return r
              if (r.originalTitle) {
                return { ...r, title: r.originalTitle, originalTitle: undefined }
              }
              return { ...r, originalTitle: r.title, title: r.altTitle, meta: r.altMeta }
            }),
          },
        }
      }),
    )
  }

  const sendMessage = (text: string) => {
    const edited = activeThread.canvas?.rows.filter(r => r.originalTitle) ?? []
    const diffPrefix = edited.length
      ? `[canvas:${activeThread.canvas!.id}]\n${edited
          .map(r => `- ${r.day}: ${r.originalTitle}\n+ ${r.day}: ${r.title}`)
          .join("\n")}\n\n`
      : ""
    const fullText = `${diffPrefix}${text}`
    setThreads(prev =>
      prev.map(t => {
        if (t.id !== activeThread.id) return t
        return {
          ...t,
          updatedAt: "now",
          canvas: t.canvas
            ? {
                ...t.canvas,
                rows: t.canvas.rows.map(r => ({ ...r, originalTitle: undefined })),
              }
            : undefined,
          messages: [
            ...t.messages,
            { id: `u_${Date.now()}`, role: "user", text: fullText, timestamp: "now" },
          ],
        }
      }),
    )
  }

  const handleApprove = (msgId: string, choice: "once" | "session" | "denied") => {
    setThreads(prev =>
      prev.map(t =>
        t.id !== activeThread.id
          ? t
          : {
              ...t,
              messages: t.messages.map(m =>
                m.id === msgId && m.approval
                  ? { ...m, approval: { ...m.approval, status: choice } }
                  : m,
              ),
            },
      ),
    )
    setInbox(prev => prev.filter(i => !(i.threadId === activeThread.id && i.kind === "approval")))
  }

  const handleFillClarify = (msgId: string, slotId: string, value: string) => {
    setThreads(prev =>
      prev.map(t =>
        t.id !== activeThread.id
          ? t
          : {
              ...t,
              messages: t.messages.map(m => {
                if (m.id !== msgId || !m.clarify) return m
                const slots = m.clarify.slots.map(s => (s.id === slotId ? { ...s, value } : s))
                const allFilled = slots.every(s => Boolean(s.value))
                return { ...m, clarify: { ...m.clarify, slots, resumed: allFilled } }
              }),
            },
      ),
    )
    setInbox(prev => prev.filter(i => !(i.threadId === activeThread.id && i.kind === "clarify")))
  }

  const handleToggleAssumption = (msgId: string, assumptionId: string) => {
    setThreads(prev =>
      prev.map(t =>
        t.id !== activeThread.id
          ? t
          : {
              ...t,
              messages: t.messages.map(m =>
                m.id !== msgId || !m.assumptions
                  ? m
                  : {
                      ...m,
                      assumptions: m.assumptions.map(a =>
                        a.id === assumptionId
                          ? { ...a, state: a.state === "applied" ? "pending" : "applied" }
                          : a,
                      ),
                    },
              ),
            },
      ),
    )
  }

  const saveNoteToUserMemory = async (note: string) => {
    const res = await fetch("/api/memory/user")
    if (!res.ok) return
    const doc = (await res.json()) as { entries: string[] }
    await fetch("/api/memory/user", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entries: [...doc.entries, note] }),
    })
  }

  const queuedDiffCount = activeThread.canvas?.rows.filter(r => r.originalTitle).length ?? 0

  return (
    <ThemeRoot theme={theme}>
      <div className="flex h-dvh w-full overflow-hidden">
        <Sidebar
          navMode={navMode}
          onNavMode={setNavMode}
          personas={personas}
          activePersonaId={activeThread.personaId}
          onSelectPersona={selectPersona}
          threads={threads}
          activeThreadId={activeThread.id}
          onSelectThread={setActiveThreadId}
          onNewThread={createThread}
          needsYouCount={needsYouCount}
          theme={theme}
          onThemeChange={setTheme}
          hermesReachable={hermesReachable}
        />

        {navMode === "thread" && (
          <>
            <ThreadView
              thread={activeThread}
              persona={activePersona}
              showCanvas={showCanvas}
              onToggleCanvas={() => setShowCanvas(v => !v)}
              onFork={forkThread}
              onSend={sendMessage}
              onApprove={handleApprove}
              onFillClarifySlot={handleFillClarify}
              onToggleAssumption={handleToggleAssumption}
              queuedDiffCount={queuedDiffCount}
            />
            {showCanvas && activeThread.canvas && (
              <CanvasPane
                canvasId={activeThread.canvas.id}
                title={activeThread.canvas.title}
                rows={activeThread.canvas.rows}
                onToggleSwap={toggleCanvasSwap}
              />
            )}
          </>
        )}

        {navMode === "inbox" && (
          <InboxView
            entries={inbox}
            personas={personas}
            onOpenThread={tid => {
              setActiveThreadId(tid)
              setNavMode("thread")
            }}
            onResolve={id => setInbox(prev => prev.filter(i => i.id !== id))}
            onSaveNoteToMemory={saveNoteToUserMemory}
          />
        )}

        {navMode === "memory" && <MemoryView />}
      </div>
    </ThemeRoot>
  )
}
