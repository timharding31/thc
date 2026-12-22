import { z } from "./zod"
import { issues, type ParseResult } from "./catalog"

/** A canvas is one mutable object pinned beside the thread: an editable table, a markdown document or a Mermaid diagram. */

export const id = z.string().regex(/^[\w-]{1,64}$/, "use letters, digits, - and _ only")
export const cellSchema = z.union([z.string().max(2000), z.number(), z.boolean(), z.null()])
export type Cell = z.infer<typeof cellSchema>

const columnSchema = z.strictObject({
  key: id,
  label: z.string().min(1).max(60),
  type: z.enum(["text", "number", "checkbox"]).default("text"),
})

const rowSchema = z.strictObject({
  id,
  cells: z.record(z.string(), cellSchema),
  alternatives: z
    .record(z.string(), z.array(z.string().min(1).max(2000)).max(8))
    .optional()
    .describe("Other values the user can swap in, by column key"),
})

export const canvasInput = z.strictObject({
  canvas_id: id.describe("Stable id. Reuse it to replace the same canvas."),
  title: z.string().min(1).max(120),
  kind: z.enum(["table", "document", "diagram"]),
  columns: z.array(columnSchema).max(8).optional().describe("Tables only"),
  rows: z.array(rowSchema).max(100).optional().describe("Tables only"),
  body: z.string().max(40_000).optional().describe("Documents: markdown. Diagrams: Mermaid source"),
})

export type CanvasColumn = z.infer<typeof columnSchema>
export type CanvasRow = z.infer<typeof rowSchema>
export type Canvas =
  | { id: string; title: string; kind: "table"; columns: CanvasColumn[]; rows: CanvasRow[] }
  | { id: string; title: string; kind: "document" | "diagram"; body: string }

/** One valid set_canvas call per kind. The prompt and the error replies show them. */
export const CANVAS_EXAMPLES: Record<Canvas["kind"], z.input<typeof canvasInput>> = {
  table: {
    canvas_id: "week-plan",
    title: "Week plan",
    kind: "table",
    columns: [{ key: "day", label: "Day" }, { key: "dish", label: "Dish" }],
    rows: [{ id: "mon", cells: { day: "Mon", dish: "Udon" }, alternatives: { dish: ["Salmon bowls"] } }],
  },
  document: { canvas_id: "spec", title: "Spec", kind: "document", body: "markdown" },
  diagram: { canvas_id: "flow", title: "Flow", kind: "diagram", body: "flowchart LR\n  app[App] --> api[API]" },
}

export function parseCanvas(input: unknown): ParseResult<Canvas> {
  const parsed = canvasInput.safeParse(input)
  if (!parsed.success) return { ok: false, errors: issues("", parsed.error) }
  const { canvas_id, title, kind, columns, rows, body } = parsed.data
  if (kind !== "table") {
    if (body === undefined) return { ok: false, errors: [`body: required for a ${kind}`] }
    return { ok: true, value: { id: canvas_id, title, kind, body } }
  }
  if (!columns?.length || !rows) return { ok: false, errors: ["columns and rows: required for a table"] }
  const errors: string[] = []
  const keys = new Set(columns.map(c => c.key))
  if (keys.size !== columns.length) errors.push("columns: keys must be unique")
  if (new Set(rows.map(r => r.id)).size !== rows.length) errors.push("rows: ids must be unique")
  for (const row of rows) {
    for (const key of [...Object.keys(row.cells), ...Object.keys(row.alternatives ?? {})]) {
      if (!keys.has(key)) errors.push(`rows.${row.id}: no column "${key}"`)
    }
  }
  if (errors.length) return { ok: false, errors }
  return { ok: true, value: { id: canvas_id, title, kind, columns, rows } }
}

export const canvasEditSchema = z.union([
  z.strictObject({ canvas: id, row: id, column: id, from: cellSchema, to: cellSchema }),
  z.strictObject({ canvas: id, addRow: z.strictObject({ id, cells: z.record(z.string(), cellSchema) }) }),
  z.strictObject({ canvas: id, removeRow: id }),
  z.strictObject({ canvas: id, body: z.string().max(40_000) }),
])
export type CanvasEdit = z.infer<typeof canvasEditSchema>

export function applyEdit(canvas: Canvas, edit: CanvasEdit): Canvas {
  if (edit.canvas !== canvas.id) return canvas
  if (canvas.kind !== "table") return "body" in edit ? { ...canvas, body: edit.body } : canvas
  if ("addRow" in edit) {
    if (canvas.rows.some(r => r.id === edit.addRow.id)) return canvas
    return { ...canvas, rows: [...canvas.rows, edit.addRow] }
  }
  if ("removeRow" in edit) return { ...canvas, rows: canvas.rows.filter(r => r.id !== edit.removeRow) }
  if ("row" in edit) {
    return {
      ...canvas,
      rows: canvas.rows.map(r => (r.id === edit.row ? { ...r, cells: { ...r.cells, [edit.column]: edit.to } } : r)),
    }
  }
  return canvas
}

/** Folds a new edit into the unsent ones, so a cell changed twice sends one diff and a change undone sends none. */
export function queueEdit(queue: CanvasEdit[], edit: CanvasEdit): CanvasEdit[] {
  if ("body" in edit) return [...queue.filter(e => !(e.canvas === edit.canvas && "body" in e)), edit]
  if ("removeRow" in edit) {
    const rest = queue.filter(e => !(e.canvas === edit.canvas && "row" in e && e.row === edit.removeRow))
    const added = rest.findIndex(e => e.canvas === edit.canvas && "addRow" in e && e.addRow.id === edit.removeRow)
    return added >= 0 ? rest.toSpliced(added, 1) : [...rest, edit]
  }
  if ("row" in edit) {
    const added = queue.findIndex(e => e.canvas === edit.canvas && "addRow" in e && e.addRow.id === edit.row)
    if (added >= 0) {
      const prev = queue[added] as Extract<CanvasEdit, { addRow: unknown }>
      const cells = { ...prev.addRow.cells, [edit.column]: edit.to }
      return queue.with(added, { ...prev, addRow: { ...prev.addRow, cells } })
    }
    const at = queue.findIndex(
      e => e.canvas === edit.canvas && "row" in e && e.row === edit.row && e.column === edit.column,
    )
    if (at < 0) return edit.from === edit.to ? queue : [...queue, edit]
    const from = (queue[at] as Extract<CanvasEdit, { row: string }>).from
    return from === edit.to ? queue.toSpliced(at, 1) : queue.with(at, { ...edit, from })
  }
  return [...queue, edit]
}

export function describeEdit(edit: CanvasEdit, canvas?: Canvas): string {
  const show = (v: Cell) => (v === null || v === "" ? "empty" : String(v))
  if ("body" in edit) return `Edited the ${canvas?.kind === "diagram" ? "diagram" : "document"}`
  if ("addRow" in edit) return `Added ${Object.values(edit.addRow.cells).filter(Boolean).map(show).join(", ") || "a row"}`
  const table = canvas?.kind === "table" ? canvas : undefined
  const rowName = (rowId: string) => {
    const row = table?.rows.find(r => r.id === rowId)
    const first = row && table ? row.cells[table.columns[0].key] : undefined
    return first ? show(first) : rowId
  }
  if ("removeRow" in edit) return `Removed ${rowName(edit.removeRow)}`
  const column = table?.columns.find(c => c.key === edit.column)?.label ?? edit.column
  return `${rowName(edit.row)}, ${column}: ${show(edit.from)} → ${show(edit.to)}`
}
