import { useQuery } from "@tanstack/react-query"
import { Button, Pressable } from "@thc/ui"
import { FileText, Search } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { Avatar, ErrorNote, SectionTitle } from "../components/Bits"
import { Composer } from "../components/Composer"
import { InboxCard } from "../components/InboxCard"
import { ThreadStatus } from "../components/Shell"
import { useStartThread } from "../lib/actions"
import { api } from "../lib/api"
import { timeAgo, useBootstrap, useInbox, useNow, usePersona, usePrefetchThread, useStored, useThreads } from "../lib/hooks"
import { takeShares } from "../lib/share"

const ROW = "flex items-center gap-3 px-3.5 py-2.5 outline-focus first:rounded-t-lg last:rounded-b-lg hover:bg-wash focus-visible:outline-2"
const LIST = "divide-y divide-line rounded-lg border border-line bg-card shadow-card"

export function HomePage({ onSearch }: { onSearch: () => void }) {
  const now = useNow()
  const boot = useBootstrap()
  const threads = useThreads()
  const inbox = useInbox()
  const canvases = useQuery({ queryKey: ["threads", "canvases"], queryFn: api.canvases })
  const [personaId, setPersonaId] = useStored("thc.persona", "")
  const [draft, setDraft] = useStored("thc.draft.home", "")
  const persona = usePersona(personaId)
  const start = useStartThread()
  const prefetch = usePrefetchThread()
  const box = useRef<HTMLTextAreaElement>(null)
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
  const send = (text: string, files: File[]) => {
    if (!persona || starting) return
    setStarting(true)
    // Not callbacks of `mutate`: they do not run when the user leaves Home during an upload, and the sent text would stay in the draft.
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
          {needs.length > 0 && (
            <section>
              <SectionTitle>Needs your call</SectionTitle>
              <div className="grid grid-cols-1 gap-2.5">{needs.slice(0, 3).map(i => <InboxCard key={i.id} item={i} compact />)}</div>
              {needs.length > 3 && <Link to="/inbox" className="mt-2 inline-block text-sm font-medium text-brand-text">{needs.length - 3} more</Link>}
            </section>
          )}
          <section>
            <SectionTitle>Agents</SectionTitle>
            <div className="grid grid-cols-3 gap-2.5">
              {boot.data?.personas.map(p => {
                const on = p.id === persona?.id
                return (
                  <Pressable
                    key={p.id}
                    aria-pressed={on}
                    onClick={() => {
                      setPersonaId(p.id)
                      box.current?.focus()
                    }}
                    className={`flex flex-col items-center gap-2 rounded-lg border bg-card px-2 py-3.5 shadow-card ${on ? "border-brand" : "border-line hover:border-line-strong"}`}
                  >
                    <img src={p.avatar} alt="" className="size-14 rounded-full" />
                    <span className="text-sm font-semibold text-strong">{p.name}</span>
                  </Pressable>
                )
              })}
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
          {Boolean(threads.data?.length) && (
            <section>
              <div className="flex items-start justify-between">
                <SectionTitle>Recent</SectionTitle>
                <Button size="icon" variant="ghost" aria-label="Search threads" className="-mt-1.5" onClick={onSearch}><Search className="size-4" /></Button>
              </div>
              <div className={LIST}>
                {threads.data?.slice(0, 8).map(t => (
                  <Link key={t.id} to={`/t/${t.id}`} onPointerDown={() => prefetch(t.id)} className={ROW}>
                    <Avatar personaId={t.personaId} />
                    <span className={`min-w-0 flex-1 truncate text-sm text-strong ${t.unread ? "font-bold" : "font-medium"}`}>{t.title}</span>
                    <ThreadStatus thread={t} />
                    <span className="text-xs text-faint">{timeAgo(t.updatedAt, now)}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
          <ErrorNote error={threads.error} />
        </div>
      </main>
      <div className="mx-auto w-full max-w-2xl shrink-0 px-3 pt-2 pb-3">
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
          personaName={persona?.name}
          placeholder={persona ? `Message ${persona.name}` : "Message"}
        />
      </div>
    </div>
  )
}
