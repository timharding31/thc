import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button, Input, Pressable, Sheet } from "@thc/ui"
import { Archive, ChevronLeft } from "lucide-react"
import { useState } from "react"
import { useNavigate } from "react-router"
import { api, type SearchHit, type Thread } from "../lib/api"
import { keys, timeAgo, useNow, useSearch, useThreads } from "../lib/hooks"
import { Avatar, Empty, ErrorNote } from "./Bits"

export function Palette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Threads" wide>
      <Views onDone={() => onOpenChange(false)} />
    </Sheet>
  )
}

// This state is inside the sheet, which drops it on closing. So the palette always opens on the search.
function Views({ onDone }: { onDone: () => void }) {
  const [archive, setArchive] = useState(false)
  return archive ? <Archived onBack={() => setArchive(false)} onDone={onDone} /> : <Results onArchive={() => setArchive(true)} onDone={onDone} />
}

function useOpenThread(onDone: () => void) {
  const navigate = useNavigate()
  return (id: string) => {
    onDone()
    void navigate(`/t/${id}`)
  }
}

function ThreadRow({ thread, now, onOpen, className }: { thread: Thread | SearchHit; now: number; onOpen: (id: string) => void; className: string }) {
  return (
    <Pressable onClick={() => onOpen(thread.id)} className={`flex items-center gap-3 rounded-md px-2.5 py-2 ${className}`}>
      <Avatar personaId={thread.personaId} className="size-7" />
      <span className="grid min-w-0 flex-1">
        <span className="truncate text-sm font-medium text-strong">{thread.title}</span>
        {"snippet" in thread && <span className="truncate text-xs text-dim">{thread.snippet}</span>}
      </span>
      {"updatedAt" in thread && <span className="text-xs text-faint">{timeAgo(thread.updatedAt, now)}</span>}
    </Pressable>
  )
}

function Results({ onArchive, onDone }: { onArchive: () => void; onDone: () => void }) {
  const { data: threads = [] } = useThreads()
  const go = useOpenThread(onDone)
  const now = useNow()
  const [query, setQuery] = useState("")
  const [index, setIndex] = useState(0)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const titleHits = threads.filter(t => words.every(w => `${t.title} ${t.preview}`.toLowerCase().includes(w))).slice(0, 50)
  const search = useSearch(query)
  const textHits = search.hits.filter(h => !titleHits.some(t => t.id === h.id))
  const hits = [...titleHits, ...textHits]
  return (
    <div className="min-h-sheet">
      <Input
        autoFocus
        type="search"
        aria-label="Search threads"
        placeholder="Search"
        value={query}
        onChange={e => {
          setQuery(e.target.value)
          setIndex(0)
        }}
        onKeyDown={e => {
          if (e.key === "ArrowDown") setIndex(i => Math.max(0, Math.min(i + 1, hits.length - 1)))
          else if (e.key === "ArrowUp") setIndex(i => Math.max(i - 1, 0))
          else if (e.key === "Enter") {
            if (hits[index]) go(hits[index].id)
          } else return
          e.preventDefault()
        }}
      />
      <div className="mt-2 grid">
        {hits.map((t, i) => (
          <ThreadRow key={t.id} thread={t} now={now} onOpen={go} className={i === index ? "bg-wash" : "hover:bg-wash"} />
        ))}
      </div>
      <ErrorNote error={search.error} />
      {!hits.length && !search.pending && !search.error && <Empty>No threads found</Empty>}
      <Pressable onClick={onArchive} className="mt-2 flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-sm font-medium text-dim hover:bg-wash pointer-coarse:py-3">
        <span className="grid size-7 place-items-center">
          <Archive className="size-4" />
        </span>
        Archived threads
      </Pressable>
    </div>
  )
}

function Archived({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const client = useQueryClient()
  const go = useOpenThread(onDone)
  const now = useNow()
  const { data: threads, error } = useQuery({ queryKey: keys.archived, queryFn: api.archivedThreads })
  const restore = useMutation({
    mutationFn: (id: string) => api.updateThread(id, { archived: false }),
    onSuccess: (_, id) => {
      void client.invalidateQueries({ queryKey: keys.thread(id) })
      return client.invalidateQueries({ queryKey: keys.threads })
    },
  })
  return (
    <div className="min-h-sheet">
      <Button size="sm" variant="ghost" onClick={onBack}>
        <ChevronLeft className="size-4" />
        Back
      </Button>
      <h3 className="mt-2 px-2.5 text-compact font-semibold text-dim">Archived</h3>
      <ErrorNote error={error ?? restore.error} />
      <div className="mt-1 grid">
        {threads?.map(t => (
          <div key={t.id} className="flex items-center gap-2 rounded-md pr-2.5 hover:bg-wash">
            <ThreadRow thread={t} now={now} onOpen={go} className="min-w-0 flex-1" />
            <Button size="sm" aria-label={`Restore ${t.title}`} disabled={restore.isPending} onClick={() => restore.mutate(t.id)}>
              Restore
            </Button>
          </div>
        ))}
      </div>
      {threads?.length === 0 && <Empty>No archived threads</Empty>}
    </div>
  )
}
