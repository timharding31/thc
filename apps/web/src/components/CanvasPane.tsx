import { applyEdit, type Canvas, type CanvasColumn, type CanvasEdit, type CanvasRow, type Cell } from "@thc/gen-ui/canvas"
import { Button, Checkbox, Menu, MenuItem, Select, Textarea } from "@thc/ui"
import { ArrowLeftRight, Pencil, Plus, Trash2, Undo2, X } from "lucide-react"
import { useState } from "react"
import { Diagram } from "./Diagram"
import { Markdown } from "./Markdown"

/** `saved` is the canvas in the transcript. `edits` are changes the agent has not seen yet. */
export function CanvasPane({
  canvases,
  activeId,
  onSelect,
  edits,
  onEdit,
  onDiscard,
  onClose,
  readOnly,
}: {
  canvases: Canvas[]
  activeId: string
  onSelect: (id: string) => void
  edits: CanvasEdit[]
  onEdit: (edit: CanvasEdit) => void
  onDiscard: () => void
  onClose: () => void
  readOnly: boolean
}) {
  const saved = canvases.find(c => c.id === activeId) ?? canvases.at(-1)
  if (!saved) return null
  const mine = edits.filter(e => e.canvas === saved.id)
  const canvas = mine.reduce(applyEdit, saved)
  return (
    <section aria-label="Canvas" data-canvas-pane data-morph="canvas" className="flex h-full min-h-0 flex-col bg-subtle">
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line px-4 pt-safe lg:pt-0">
        {canvases.length > 1 ? (
          <Select aria-label="Canvas" value={saved.id} onChange={e => onSelect(e.target.value)} className="min-w-0 flex-1 font-semibold">
            {canvases.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
          </Select>
        ) : (
          <h2 data-morph="canvas-title" className="min-w-0 flex-1 truncate font-bold text-strong">{canvas.title}</h2>
        )}
        {mine.length > 0 && (
          <Button size="sm" variant="ghost" onClick={onDiscard}>
            <Undo2 className="size-4" />
            Undo {mine.length === 1 ? "edit" : `${mine.length} edits`}
          </Button>
        )}
        <Button size="icon" variant="ghost" aria-label="Close canvas" onClick={onClose}><X className="size-4.5" /></Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-safe-4">
        {canvas.kind === "table" ? (
          <Table canvas={canvas} edits={mine} onEdit={onEdit} readOnly={readOnly} />
        ) : (
          <Source key={canvas.id} canvas={canvas} onEdit={onEdit} readOnly={readOnly} />
        )}
      </div>
    </section>
  )
}

function Table({ canvas, edits, onEdit, readOnly }: { canvas: Extract<Canvas, { kind: "table" }>; edits: CanvasEdit[]; onEdit: (e: CanvasEdit) => void; readOnly: boolean }) {
  const [first, ...rest] = canvas.columns
  const touched = new Set(edits.flatMap(e => ("row" in e ? [`${e.row}/${e.column}`] : "addRow" in e ? [e.addRow.id] : [])))
  const cell = (row: CanvasRow, column: CanvasColumn, lead = false) => (
    <CellField
      // A new saved value starts a new draft.
      key={String(row.cells[column.key] ?? "")}
      row={row}
      column={column}
      lead={lead}
      readOnly={readOnly}
      changed={touched.has(`${row.id}/${column.key}`) || touched.has(row.id)}
      onChange={to => onEdit({ canvas: canvas.id, row: row.id, column: column.key, from: row.cells[column.key] ?? null, to })}
    />
  )
  return (
    <div className="mx-auto max-w-3xl">
      <ul className="divide-y divide-line rounded-lg border border-line bg-card shadow-card">
        {canvas.rows.map(row => (
          <li key={row.id} className="group flex items-start gap-1 py-2 pr-1.5 pl-3.5">
            <div className="min-w-0 flex-1">
              {cell(row, first, true)}
              {rest.map(column => (
                <div key={column.key} className="flex items-start gap-2 text-sm">
                  <span className="w-20 shrink-0 py-1 text-dim">{column.label}</span>
                  <div className="min-w-0 flex-1">{cell(row, column)}</div>
                </div>
              ))}
            </div>
            {!readOnly && (
              <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove ${row.cells[first.key] ?? "row"}`}
                  onClick={() => onEdit({ canvas: canvas.id, removeRow: row.id })}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            )}
          </li>
        ))}
        {!canvas.rows.length && <li className="px-3.5 py-6 text-center text-sm text-dim">No rows</li>}
      </ul>
      {!readOnly && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2"
          onClick={() => onEdit({ canvas: canvas.id, addRow: { id: `new-${Date.now().toString(36)}`, cells: {} } })}
        >
          <Plus className="size-4" />
          Add row
        </Button>
      )}
    </div>
  )
}

function CellField({ row, column, lead, readOnly, changed, onChange }: { row: CanvasRow; column: CanvasColumn; lead: boolean; readOnly: boolean; changed: boolean; onChange: (to: Cell) => void }) {
  const value = row.cells[column.key] ?? null
  const shown = value === null ? "" : String(value)
  const [draft, setDraft] = useState(shown)

  if (column.type === "checkbox") {
    return <Checkbox aria-label={column.label} className="my-1.5" checked={value === true} disabled={readOnly} onChange={e => onChange(e.target.checked)} />
  }
  const commit = () => {
    const text = draft.trim()
    if (text === shown) return
    if (column.type === "number") {
      const n = Number(text)
      if (text && Number.isNaN(n)) return setDraft(shown)
      onChange(text ? n : null)
    } else onChange(text)
  }
  const options = [...new Set(row.alternatives?.[column.key] ?? [])].filter(o => o !== shown)
  return (
    <div className="flex items-start gap-1">
      <Textarea
        variant="inline"
        tone={changed ? "warning" : "default"}
        rows={1}
        aria-label={column.label}
        value={draft}
        readOnly={readOnly}
        placeholder={column.label}
        inputMode={column.type === "number" ? "decimal" : undefined}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault()
            e.currentTarget.blur()
          } else if (e.key === "Escape") setDraft(shown)
        }}
        className={`-ml-2 ${lead ? "font-semibold" : ""}`}
      />
      {!readOnly && options.length > 0 && (
        <Menu trigger={<Button size="icon" variant="ghost" aria-label={`Swap ${column.label}`}><ArrowLeftRight className="size-4" /></Button>}>
          {options.map(o => <MenuItem key={o} icon={null} onClick={() => onChange(o)}>{o}</MenuItem>)}
        </Menu>
      )}
    </div>
  )
}

/** Shows what a body draws, and edits the body as text. */
function Source({ canvas, onEdit, readOnly }: { canvas: Extract<Canvas, { body: string }>; onEdit: (e: CanvasEdit) => void; readOnly: boolean }) {
  const [draft, setDraft] = useState<string | null>(null)
  if (draft !== null) {
    return (
      <div className="flex h-full flex-col gap-2">
        <Textarea autoFocus aria-label={canvas.title} value={draft} onChange={e => setDraft(e.target.value)} className="min-h-72 flex-1 font-mono text-compact leading-5" />
        <div className="flex justify-end gap-2">
          <Button onClick={() => setDraft(null)}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              if (draft !== canvas.body) onEdit({ canvas: canvas.id, body: draft })
              setDraft(null)
            }}
          >
            Done
          </Button>
        </div>
      </div>
    )
  }
  const edit = !readOnly && (
    <Button size="sm" onClick={() => setDraft(canvas.body)}>
      <Pencil className="size-3.5" />
      Edit
    </Button>
  )
  if (canvas.kind === "diagram") {
    return (
      <div className="flex max-h-full flex-col rounded-lg border border-line bg-card p-4 shadow-card">
        <Diagram title={canvas.title} source={canvas.body}>{edit}</Diagram>
      </div>
    )
  }
  return (
    <div className="mx-auto max-w-3xl rounded-lg border border-line bg-card p-4 shadow-card">
      <Markdown text={canvas.body} />
      {edit && <div className="mt-4">{edit}</div>}
    </div>
  )
}
