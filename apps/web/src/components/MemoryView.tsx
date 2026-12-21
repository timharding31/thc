import { useEffect, useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { Badge, Button } from "@thc/ui"
import type { MemoryDoc } from "../types"

export function MemoryView() {
  const [target, setTarget] = useState<"user" | "memory">("user")
  const [doc, setDoc] = useState<MemoryDoc | null>(null)
  const [editingIdx, setEditingIdx] = useState<number | null>(null)
  const [editText, setEditText] = useState("")
  const [newEntry, setNewEntry] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [savedFlag, setSavedFlag] = useState(false)

  const load = async (t: "user" | "memory") => {
    setError(null)
    const res = await fetch(`/api/memory/${t}`)
    if (!res.ok) {
      setError("Could not load memory file from @thc/api")
      return
    }
    setDoc((await res.json()) as MemoryDoc)
  }

  useEffect(() => {
    void load(target)
    setEditingIdx(null)
  }, [target])

  const persist = async (nextEntries: string[]) => {
    setError(null)
    const res = await fetch(`/api/memory/${target}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entries: nextEntries }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || "Failed to save")
      return
    }
    setDoc(data as MemoryDoc)
    setEditingIdx(null)
    setSavedFlag(true)
    setTimeout(() => setSavedFlag(false), 2000)
  }

  const pct = doc ? Math.min(100, Math.round((doc.chars / doc.limit) * 100)) : 0

  return (
    <main className="flex h-dvh min-w-0 flex-1 flex-col bg-[var(--bg)]">
      <header className="flex h-13 shrink-0 items-center justify-between border-b border-[var(--line)] px-6">
        <div className="flex items-center gap-3">
          <h1 className="text-sm font-bold text-[var(--fg-strong)]">Memory &amp; Profiles</h1>
          <span className="font-mono text-[11px] text-[var(--fg-faint)]">profile: default</span>
          {savedFlag && <Badge tone="success">Saved</Badge>}
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" variant={target === "user" ? "primary" : "outline"} onClick={() => setTarget("user")}>
            USER.md
          </Button>
          <Button size="sm" variant={target === "memory" ? "primary" : "outline"} onClick={() => setTarget("memory")}>
            MEMORY.md
          </Button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto flex max-w-2xl flex-col gap-4">
          {doc && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-[var(--fg-dim)]">{doc.file}</span>
                <span className="font-mono text-[var(--fg-strong)]">
                  {doc.chars.toLocaleString()} / {doc.limit.toLocaleString()} ({pct}%)
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--line)]">
                <div
                  className="h-full rounded-full bg-[var(--brand)] transition-[width] duration-200"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-[10px] bg-[var(--danger-bg)] px-3 py-2 text-xs font-medium text-[var(--danger)]">
              {error}
            </div>
          )}

          {doc?.entries.map((entry, idx) => {
            const isEditing = editingIdx === idx
            return (
              <div
                key={idx}
                className={`rounded-[12px] border bg-[var(--card)] p-3.5 shadow-[var(--sh-card)] ${
                  isEditing ? "border-[var(--brand)]" : "border-[var(--line)]"
                }`}
              >
                {isEditing ? (
                  <div className="flex flex-col gap-2.5">
                    <textarea
                      value={editText}
                      onChange={e => setEditText(e.target.value)}
                      rows={3}
                      className="w-full rounded-[8px] border border-[var(--line-strong)] bg-[var(--bg-subtle)] p-2.5 text-[13px] text-[var(--fg-strong)] focus:border-[var(--focus)] focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void persist(doc.entries.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setEditingIdx(null)}>
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() =>
                          void persist(doc.entries.map((v, i) => (i === idx ? editText : v)))
                        }
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <p className="m-0 text-[13px] leading-relaxed text-[var(--fg)]">{entry}</p>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingIdx(idx)
                        setEditText(entry)
                      }}
                    >
                      Edit
                    </Button>
                  </div>
                )}
              </div>
            )
          })}

          {doc && (
            <div className="flex gap-2 pt-2">
              <input
                value={newEntry}
                onChange={e => setNewEntry(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter" && newEntry.trim()) {
                    void persist([...doc.entries, newEntry.trim()])
                    setNewEntry("")
                  }
                }}
                placeholder={`Add entry to ${target === "user" ? "USER.md" : "MEMORY.md"}…`}
                className="h-9 flex-1 rounded-[10px] border border-[var(--line-strong)] bg-[var(--card)] px-3 text-[13px] text-[var(--fg-strong)] placeholder:text-[var(--fg-faint)] focus:border-[var(--focus)] focus:outline-none"
              />
              <Button
                variant="primary"
                onClick={() => {
                  if (!newEntry.trim()) return
                  void persist([...doc.entries, newEntry.trim()])
                  setNewEntry("")
                }}
                disabled={!newEntry.trim()}
              >
                <Plus className="h-4 w-4" /> Add
              </Button>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
