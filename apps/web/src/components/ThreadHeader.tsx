import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button, Input, Menu, MenuItem, Pressable, Sheet } from "@thc/ui"
import { Archive, ArchiveRestore, Check, ChevronLeft, Ellipsis, GitFork, PanelRight, Pencil, Pin, PinOff, Trash2 } from "lucide-react"
import { useState } from "react"
import { useNavigate } from "react-router"
import { api, type Thread } from "../lib/api"
import { keys } from "../lib/hooks"
import { morphThread } from "../lib/morph"
import { Avatar, ErrorNote } from "./Bits"

type Dialog = "rename" | "delete" | "model" | null

export function ThreadHeader({ thread, onCanvas, onError }: { thread: Thread; onCanvas?: () => void; onError: (error: unknown) => void }) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<Dialog>(null)
  const refresh = () => {
    void client.invalidateQueries({ queryKey: keys.threads })
    void client.invalidateQueries({ queryKey: keys.thread(thread.id) })
  }
  const update = useMutation({ mutationFn: (patch: Parameters<typeof api.updateThread>[1]) => api.updateThread(thread.id, patch), onSuccess: refresh, onError })
  const fork = useMutation({
    mutationFn: () => api.forkThread(thread.id),
    onSuccess: t => {
      refresh()
      void navigate(`/t/${t.id}`)
    },
    onError,
  })
  const remove = useMutation({
    mutationFn: () => api.deleteThread(thread.id),
    onSuccess: () => {
      void navigate("/", { replace: true })
      client.removeQueries({ queryKey: keys.thread(thread.id) })
      void client.invalidateQueries({ queryKey: keys.threads })
    },
  })
  const mine = thread.source === "app"
  return (
    <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line px-2 pt-safe md:px-4">
      <Button size="icon" variant="ghost" aria-label="Home" className="md:hidden" onClick={() => morphThread(thread.id, () => void navigate("/"))}><ChevronLeft className="size-5" /></Button>
      <span style={{ viewTransitionName: "thread-avatar" }}><Avatar personaId={thread.personaId} /></span>
      <div className="min-w-0 flex-1">
        <h1 style={{ viewTransitionName: "thread-title" }} className="truncate text-reading leading-5 font-bold text-strong">{thread.title}</h1>
        {mine ? (
          <Pressable onClick={() => setDialog("model")} className="block max-w-full truncate rounded-sm font-mono text-xs leading-4 text-dim hover:text-strong pointer-coarse:py-1">
            {thread.model ?? "Model"}
          </Pressable>
        ) : (
          <div className="text-xs leading-4 text-dim">Signal</div>
        )}
      </div>
      {onCanvas && (
        <Button size="sm" onClick={onCanvas}>
          <PanelRight className="size-3.5" />
          Canvas
        </Button>
      )}
      {mine && (
        <Menu trigger={<Button size="icon" variant="ghost" aria-label="Thread menu"><Ellipsis className="size-4.5" /></Button>}>
          <MenuItem icon={<Pencil className="size-4" />} onClick={() => setDialog("rename")}>Rename</MenuItem>
          <MenuItem icon={thread.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />} onClick={() => update.mutate({ pinned: !thread.pinned })}>
            {thread.pinned ? "Unpin" : "Pin"}
          </MenuItem>
          <MenuItem icon={<GitFork className="size-4" />} onClick={() => fork.mutate()}>Fork</MenuItem>
          {thread.archived ? (
            <MenuItem icon={<ArchiveRestore className="size-4" />} onClick={() => update.mutate({ archived: false })}>Restore</MenuItem>
          ) : (
            <MenuItem icon={<Archive className="size-4" />} onClick={() => update.mutate({ archived: true }, { onSuccess: () => void navigate("/") })}>Archive</MenuItem>
          )}
          <MenuItem danger icon={<Trash2 className="size-4" />} onClick={() => setDialog("delete")}>Delete</MenuItem>
        </Menu>
      )}
      <Sheet open={dialog === "rename"} onOpenChange={o => !o && setDialog(null)} title="Rename thread">
        <form
          className="flex gap-2 pt-1"
          onSubmit={e => {
            e.preventDefault()
            const title = String(new FormData(e.currentTarget).get("title")).trim()
            if (title) update.mutate({ title })
            setDialog(null)
          }}
        >
          <Input autoFocus name="title" aria-label="Title" maxLength={120} defaultValue={thread.title} onFocus={e => e.target.select()} />
          <Button type="submit" variant="primary">Rename</Button>
        </form>
      </Sheet>
      <Sheet open={dialog === "delete"} onOpenChange={o => !o && setDialog(null)} title="Delete this thread?">
        <ErrorNote error={remove.error} />
        <div className="flex gap-2 pt-1">
          <Button className="flex-1" onClick={() => setDialog(null)}>Cancel</Button>
          <Button variant="danger" className="flex-1" disabled={remove.isPending} onClick={() => remove.mutate()}>Delete</Button>
        </div>
      </Sheet>
      <Sheet open={dialog === "model"} onOpenChange={o => !o && setDialog(null)} title="Model">
        <ModelPicker thread={thread} onDone={() => { setDialog(null); refresh() }} />
      </Sheet>
    </header>
  )
}

function ModelPicker({ thread, onDone }: { thread: Thread; onDone: () => void }) {
  const { data, error } = useQuery({ queryKey: keys.models, queryFn: api.models, staleTime: 300_000 })
  const [query, setQuery] = useState("")
  const pick = useMutation({ mutationFn: (m: { provider: string; model: string }) => api.setModel(thread.id, m.provider, m.model), onSuccess: onDone })
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return (
    <div className="min-h-sheet sm:min-h-96">
      <Input type="search" aria-label="Search models" placeholder="Search" value={query} onChange={e => setQuery(e.target.value)} />
      <div className="mt-2"><ErrorNote error={error ?? pick.error} /></div>
      {data?.providers.toSorted((a, b) => Number(b.slug === data.current.provider) - Number(a.slug === data.current.provider)).map(p => {
        const models = p.models.filter(m => words.every(w => `${p.name} ${m}`.toLowerCase().includes(w)))
        return models.length ? (
          <section key={p.slug} className="mt-3">
            <h3 className="px-2.5 text-compact font-semibold text-dim">{p.name}</h3>
            {models.map(m => (
              <Pressable
                key={m}
                disabled={pick.isPending}
                onClick={() => pick.mutate({ provider: p.slug, model: m })}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 font-mono text-compact break-all text-strong hover:bg-wash pointer-coarse:py-3"
              >
                {m}
                {m === thread.model && <Check className="size-4 shrink-0 text-brand-text" />}
              </Pressable>
            ))}
          </section>
        ) : null
      })}
    </div>
  )
}
