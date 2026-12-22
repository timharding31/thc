import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button, Pressable, Textarea } from "@thc/ui"
import { Plus, Trash2 } from "lucide-react"
import { useState } from "react"
import { Empty, ErrorNote, Page } from "../components/Bits"
import { api, type MemoryTarget } from "../lib/api"
import { keys } from "../lib/hooks"

const TABS: { id: MemoryTarget; label: string }[] = [
  { id: "user", label: "About you" },
  { id: "memory", label: "Hermes' notes" },
]

export function MemoryPage() {
  const [target, setTarget] = useState<MemoryTarget>("user")
  return (
    <Page title="Memory">
      <div role="tablist" className="mb-4 flex gap-1 rounded-md bg-subtle p-1">
        {TABS.map(t => (
          <Pressable
            key={t.id}
            role="tab"
            aria-selected={t.id === target}
            onClick={() => setTarget(t.id)}
            className={`flex flex-1 justify-center rounded-sm py-1.5 text-sm font-semibold pointer-coarse:py-2.5 ${t.id === target ? "bg-raised text-strong" : "text-dim"}`}
          >
            {t.label}
          </Pressable>
        ))}
      </div>
      <Entries key={target} target={target} />
    </Page>
  )
}

function Entries({ target }: { target: MemoryTarget }) {
  const client = useQueryClient()
  const key = [...keys.memory, target]
  const { data: doc, error } = useQuery({ queryKey: key, queryFn: () => api.memory(target) })
  const [editing, setEditing] = useState<number | null>(null)
  const [draft, setDraft] = useState("")
  const save = useMutation({
    mutationFn: (entries: string[]) => api.saveMemory(target, entries, doc!.version),
    onSuccess: next => {
      client.setQueryData(key, next)
      setEditing(null)
    },
    // Hermes changed the file meanwhile. Load its version and keep the draft open.
    onError: () => void client.invalidateQueries({ queryKey: key }),
  })
  if (!doc) return <ErrorNote error={error} />

  const adding = editing === doc.entries.length
  const open = (index: number) => {
    save.reset()
    setDraft(doc.entries[index] ?? "")
    setEditing(index)
  }
  const commit = () => {
    const text = draft.trim()
    if (!text) return setEditing(null)
    save.mutate(adding ? [...doc.entries, text] : doc.entries.with(editing!, text))
  }
  const editor = (
    <div className="p-2.5">
      <Textarea autoFocus aria-label="Entry" value={draft} onChange={e => setDraft(e.target.value)} className="field-sizing-content min-h-20" />
      <div className="mt-2 flex gap-2">
        {!adding && (
          <Button size="icon" variant="danger" aria-label="Delete" disabled={save.isPending} onClick={() => save.mutate(doc.entries.toSpliced(editing!, 1))}>
            <Trash2 className="size-4" />
          </Button>
        )}
        <span className="flex-1" />
        <Button size="sm" onClick={() => setEditing(null)}>Cancel</Button>
        <Button size="sm" variant="primary" disabled={save.isPending} onClick={commit}>Save</Button>
      </div>
    </div>
  )
  const used = doc.chars / doc.limit
  return (
    <div className="grid grid-cols-1 gap-3">
      <ErrorNote error={save.error} />
      <div className="flex items-center gap-3 text-xs text-dim tabular-nums">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
          <div className={`h-full rounded-full ${used > 0.9 ? "bg-warning" : "bg-brand"}`} style={{ width: `${Math.min(100, used * 100)}%` }} />
        </div>
        {doc.chars.toLocaleString()} / {doc.limit.toLocaleString()} characters
      </div>
      {(doc.entries.length > 0 || adding) && (
        <div className="divide-y divide-line rounded-lg border border-line bg-card shadow-card">
          {doc.entries.map((entry, i) =>
            i === editing ? (
              <div key={i}>{editor}</div>
            ) : (
              <Pressable key={i} onClick={() => open(i)} className="block w-full px-4 py-3 text-sm leading-6 break-words whitespace-pre-wrap text-fg first:rounded-t-lg last:rounded-b-lg hover:bg-wash">
                {entry}
              </Pressable>
            ),
          )}
          {adding && editor}
        </div>
      )}
      {!doc.entries.length && !adding && <Empty>Nothing saved yet</Empty>}
      {!adding && (
        <Button className="w-fit" onClick={() => open(doc.entries.length)}>
          <Plus className="size-4" />
          Add
        </Button>
      )}
    </div>
  )
}
