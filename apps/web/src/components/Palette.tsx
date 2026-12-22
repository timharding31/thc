import { Input, Pressable, Sheet } from "@thc/ui"
import { useState } from "react"
import { useNavigate } from "react-router"
import { timeAgo, useNow, useSearch, useThreads } from "../lib/hooks"
import { Avatar, Empty, ErrorNote } from "./Bits"

export function Palette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Threads" wide>
      <Results onDone={() => onOpenChange(false)} />
    </Sheet>
  )
}

function Results({ onDone }: { onDone: () => void }) {
  const { data: threads = [] } = useThreads()
  const navigate = useNavigate()
  const now = useNow()
  const [query, setQuery] = useState("")
  const [index, setIndex] = useState(0)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const titleHits = threads.filter(t => words.every(w => `${t.title} ${t.preview}`.toLowerCase().includes(w))).slice(0, 50)
  const search = useSearch(query)
  const textHits = search.hits.filter(h => !titleHits.some(t => t.id === h.id))
  const hits = [...titleHits, ...textHits]
  const go = (id: string | undefined) => {
    if (!id) return
    onDone()
    void navigate(`/t/${id}`)
  }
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
          else if (e.key === "Enter") go(hits[index]?.id)
          else return
          e.preventDefault()
        }}
      />
      <div className="mt-2 grid">
        {hits.map((t, i) => (
          <Pressable key={t.id} onClick={() => go(t.id)} className={`flex items-center gap-3 rounded-md px-2.5 py-2 ${i === index ? "bg-wash" : "hover:bg-wash"}`}>
            <Avatar personaId={t.personaId} className="size-7" />
            <span className="grid min-w-0 flex-1">
              <span className="truncate text-sm font-medium text-strong">{t.title}</span>
              {"snippet" in t && <span className="truncate text-xs text-dim">{t.snippet}</span>}
            </span>
            {"updatedAt" in t && <span className="text-xs text-faint">{timeAgo(t.updatedAt, now)}</span>}
          </Pressable>
        ))}
      </div>
      <ErrorNote error={search.error} />
      {!hits.length && !search.pending && !search.error && <Empty>No threads found</Empty>}
    </div>
  )
}
