import { useQuery } from "@tanstack/react-query"
import { Button, Pressable } from "@thc/ui"
import { FileText, Plus, Search } from "lucide-react"
import { useEffect, useRef, useState, type PointerEvent } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { Avatar, ErrorNote, SectionTitle } from "../components/Bits"
import { Cat, type Mood } from "../components/cat/Cat"
import { Composer } from "../components/Composer"
import { NeedsYou, useDecisions } from "../components/NeedsYou"
import { ThreadStatus } from "../components/Shell"
import { useStartThread } from "../lib/actions"
import { accent } from "../lib/accent"
import { api, type Persona, type Thread } from "../lib/api"
import { timeAgo, useBootstrap, useInbox, useNow, usePersona, usePrefetchThread, useStored, useThreads } from "../lib/hooks"
import { morphThread } from "../lib/morph"
import { takeShares } from "../lib/share"

const ROW = "flex items-center gap-3 px-3.5 py-2.5 outline-focus first:rounded-t-lg last:rounded-b-lg hover:bg-wash focus-visible:outline-2"
const MOODS = { working: "Working", needs: "Needs you", idle: "Napping" } satisfies Partial<Record<Mood, string>>
const LIST = "divide-y divide-line rounded-lg border border-line bg-card shadow-card"

export function HomePage({ onSearch }: { onSearch: () => void }) {
  const now = useNow()
  const navigate = useNavigate()
  const boot = useBootstrap()
  const threads = useThreads()
  const inbox = useInbox()
  const canvases = useQuery({ queryKey: ["threads", "canvases"], queryFn: api.canvases })
  const [personaId, setPersonaId] = useStored("thc.persona", "")
  const [draft, setDraft] = useStored("thc.draft.home", "")
  const persona = usePersona(personaId)
  const start = useStartThread()
  const box = useRef<HTMLTextAreaElement>(null)
  const agents = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (persona?.id) agents.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [persona?.id])
  const [starting, setStarting] = useState(false)
  const [params, setParams] = useSearchParams()
  const share = params.get("share")
  const [shared, setShared] = useState<File[]>([])
  const [shareFailed, setShareFailed] = useState(share === "failed")
  const uploads = boot.data?.uploads ?? false
  const held = uploads ? shared : []

  // The draft may change while the share is read.
  const latestDraft = useRef(draft)
  useEffect(() => {
    latestDraft.current = draft
  }, [draft])
  useEffect(() => {
    if (!share) return
    setParams({}, { replace: true })
    takeShares().then(
      ({ text, files }) => {
        if (text) setDraft([latestDraft.current.trimEnd(), text].filter(Boolean).join("\n"))
        setShared(current => [...current, ...files])
      },
      () => setShareFailed(true),
    )
  }, [share, setParams, setDraft])

  const needs = inbox.data?.filter(i => i.bucket === "needs_you" && !i.resolvedAt) ?? []
  const { cards, leaving, remove } = useDecisions(needs)
  // Work without a known agent shows the first agent's avatar, so that agent's cat acts for it.
  const agentOf = (id: string | null) => (boot.data?.personas.find(p => p.id === id) ?? boot.data?.personas[0])?.id
  const moodOf = (id: string) =>
    [...needs, ...leaving].some(i => agentOf(i.personaId) === id) ? "needs" : threads.data?.some(t => t.running && t.personaId === id) ? "working" : "idle"
  const send = (text: string, files: File[]) => {
    if (!persona || starting) return
    setStarting(true)
    // Callbacks passed to `mutate` do not run if the user leaves Home during an upload, and the sent text would stay in the draft.
    void start
      .mutateAsync({ personaId: persona.id, text, files })
      .then(() => setDraft(""), () => setDraft(text))
      .finally(() => setStarting(false))
  }

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-safe">
        <div className="mx-auto grid max-w-2xl gap-6 px-4 py-5 [&>*]:min-w-0">
          <ErrorNote error={boot.error ?? (boot.data && !boot.data.hermesReachable ? "Hermes is not responding" : null)} />
          <NeedsYou needs={needs} cards={cards} leaving={leaving} onGone={remove} />
          <section>
            <SectionTitle>Agents</SectionTitle>
            {/* Three and a half tiles fit, so it shows that there are more. The top padding is room for the cats' hats. */}
            <div ref={agents} style={{ gridAutoColumns: "calc((100% - 0.875rem) / 3.5)", scrollbarWidth: "none" }} className="-mx-4 -mt-3 -mb-2 grid scroll-px-4 grid-flow-col gap-2.5 overflow-x-auto overscroll-x-contain px-4 pt-10 pb-2 motion-safe:scroll-smooth">
              {boot.data?.personas.map(p => (
                <AgentCard
                  key={p.id}
                  persona={p}
                  mood={moodOf(p.id)}
                  on={p.id === persona?.id}
                  onClick={() => {
                    setPersonaId(p.id)
                    box.current?.focus()
                  }}
                  onEdit={() => void navigate(`/agents/${p.id}`)}
                />
              ))}
              {boot.data && (
                <Pressable onClick={() => void navigate("/agents/new")} className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong text-center text-sm font-medium text-dim hover:bg-wash hover:text-strong">
                  <Plus className="size-5" />
                  New agent
                </Pressable>
              )}
            </div>
            {persona && persona.starters.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {persona.starters.map(s => (
                  <Pressable key={s} disabled={starting} onClick={() => send(s, [])} className="rounded-full border border-line-strong px-3 py-1.5 text-compact font-medium text-strong hover:bg-wash pointer-coarse:py-2">
                    {s}
                  </Pressable>
                ))}
              </div>
            )}
          </section>
          {Boolean(canvases.data?.length) && (
            <section>
              <SectionTitle>Canvases</SectionTitle>
              <div className={LIST}>
                {canvases.data?.map(c => (
                  <Link key={`${c.sessionId}/${c.canvasId}`} to={`/t/${c.sessionId}?canvas=${c.canvasId}`} className={ROW}>
                    <FileText className="size-4 text-dim" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-strong">{c.title}</span>
                    <span className="text-xs text-faint">{timeAgo(c.updatedAt, now)}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
          {Boolean(threads.data?.length) && <RecentThreads threads={threads.data!.slice(0, 8)} onSearch={onSearch} />}
          <ErrorNote error={threads.error} />
        </div>
      </main>
      <div {...accent(persona?.look.color)} className="mx-auto w-full max-w-2xl shrink-0 px-3 pt-2 pb-3">
        {shareFailed && <div className="mb-2"><ErrorNote error="The shared content could not be read. Share it again." /></div>}
        {boot.data && !uploads && shared.length > 0 && <div className="mb-2"><ErrorNote error="Uploads are off, so the shared files cannot be attached." /></div>}
        {start.error && <div className="mb-2"><ErrorNote error={start.error} /></div>}
        <Composer
          ref={box}
          value={draft}
          onChange={setDraft}
          disabled={starting || !persona}
          onSend={text => send(text, held)}
          held={held}
          onRemoveHeld={file => setShared(shared.filter(f => f !== file))}
          personaId={persona?.id}
          placeholder={persona ? `Message ${persona.name}` : "Message"}
        />
      </div>
    </div>
  )
}

const HOLD_MS = 500
const HOLD_SLOP = 10

/**
 * Opens on a long press, a right click or F2. The timer is for iOS, which sends no contextmenu event for a long press.
 * A scroll cancels the pointer, which ends the press.
 */
function useHold(open: () => void) {
  const press = useRef<{ timer: number; x: number; y: number } | null>(null)
  const end = () => {
    if (press.current) clearTimeout(press.current.timer)
    press.current = null
  }
  useEffect(() => end, [])
  return {
    onPointerDown: (e: PointerEvent) => {
      end()
      if (e.button === 0) press.current = { timer: window.setTimeout(open, HOLD_MS), x: e.clientX, y: e.clientY }
    },
    onPointerMove: (e: PointerEvent) => {
      if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > HOLD_SLOP) end()
    },
    onPointerUp: end,
    onPointerCancel: end,
    onPointerLeave: end,
    onContextMenu: (e: { preventDefault: () => void }) => {
      e.preventDefault()
      end()
      open()
    },
    onKeyDown: (e: { key: string }) => {
      if (e.key === "F2") open()
    },
    "aria-keyshortcuts": "F2",
  }
}

export function AgentCard({ persona, mood, on, onClick, onEdit }: { persona: Persona; mood: keyof typeof MOODS; on: boolean; onClick: () => void; onEdit: () => void }) {
  const hold = useHold(onEdit)
  return (
    <Pressable
      {...accent(persona.look.color)}
      data-agent={persona.id}
      aria-pressed={on}
      onClick={onClick}
      {...hold}
      style={{ ...accent(persona.look.color).style, WebkitTouchCallout: "none" }}
      className={`flex min-w-0 select-none flex-col items-center rounded-lg border bg-card pb-3 shadow-card ${on ? "border-brand" : "border-line hover:border-line-strong"}`}
    >
      <span data-cat-stage style={{ backgroundColor: persona.look.color }} className="mb-2 flex h-16.5 w-full justify-center rounded-t-lg">
        <Cat look={persona.look} mood={mood} className="-mt-6.5 size-29.5 shrink-0" />
      </span>
      <span className="text-sm font-semibold text-strong">{persona.name}</span>{" "}
      <span className={`text-xs font-medium ${mood === "needs" ? "text-need" : mood === "working" ? "text-brand-text" : "text-dim"}`}>{MOODS[mood]}</span>
    </Pressable>
  )
}

export function RecentThreads({ threads, onSearch }: { threads: Thread[]; onSearch: () => void }) {
  const now = useNow()
  const navigate = useNavigate()
  const prefetch = usePrefetchThread()
  return (
    <section>
      <div className="flex items-start justify-between">
        <SectionTitle>Recent</SectionTitle>
        <Button size="icon" variant="ghost" aria-label="Search threads" className="-mt-1.5" onClick={onSearch}><Search className="size-4" /></Button>
      </div>
      <div className={LIST}>
        {threads.map(t => (
          <Link
            key={t.id}
            to={`/t/${t.id}`}
            data-thread={t.id}
            onPointerDown={() => prefetch(t.id)}
            onClick={e => {
              // The browser opens these in a new tab or window.
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
              e.preventDefault()
              morphThread(t.id, () => void navigate(`/t/${t.id}`))
            }}
            className={ROW}
          >
            <span data-morph="thread-avatar"><Avatar personaId={t.personaId} /></span>
            <span data-morph="thread-title" className={`min-w-0 flex-1 truncate text-sm text-strong ${t.unread ? "font-bold" : "font-medium"}`}>{t.title}</span>
            <ThreadStatus thread={t} />
            <span className="text-xs text-faint">{timeAgo(t.updatedAt, now)}</span>
          </Link>
        ))}
      </div>
    </section>
  )
}
