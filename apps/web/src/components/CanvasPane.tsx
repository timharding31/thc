import { RotateCcw, ArrowLeftRight } from "lucide-react"
import { Badge, Button } from "@thc/ui"
import type { CanvasRow } from "../types"

export function CanvasPane({
  canvasId,
  title,
  rows,
  onToggleSwap,
}: {
  canvasId: string
  title: string
  rows: CanvasRow[]
  onToggleSwap: (rowId: string) => void
}) {
  const editedRows = rows.filter(r => r.originalTitle)
  const diffLines = editedRows
    .map(r => `- ${r.day}: ${r.originalTitle}\n+ ${r.day}: ${r.title} (${r.meta})`)
    .join("\n")

  return (
    <aside className="flex h-dvh w-96 shrink-0 flex-col border-l border-[var(--line)] bg-[var(--bg-subtle)]">
      <header className="flex h-13 shrink-0 items-center justify-between border-b border-[var(--line)] px-4">
        <div className="min-w-0">
          <div className="text-[10px] font-bold tracking-[0.07em] text-[var(--fg-faint)] uppercase">
            Pinned canvas
          </div>
          <div className="truncate text-[13.5px] font-bold text-[var(--fg-strong)]">{title}</div>
        </div>
        {editedRows.length > 0 && (
          <Badge tone="warning">
            {editedRows.length} {editedRows.length === 1 ? "edit" : "edits"}
          </Badge>
        )}
      </header>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
        <div className="overflow-hidden rounded-[14px] border border-[var(--line)] bg-[var(--card)] shadow-[var(--sh-card)]">
          {rows.map(row => {
            const edited = Boolean(row.originalTitle)
            return (
              <div
                key={row.id}
                className={`grid grid-cols-[42px_1fr_auto] items-center gap-2.5 border-b border-[var(--line)] px-3.5 py-2.5 last:border-b-0 ${
                  edited ? "bg-[var(--wash)]" : ""
                }`}
              >
                <span
                  className={`font-mono text-xs ${
                    edited ? "font-semibold text-[var(--brand-text)]" : "text-[var(--fg-faint)]"
                  }`}
                >
                  {row.day}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] font-semibold text-[var(--fg-strong)]">
                    {row.title}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--fg-dim)]">{row.meta}</div>
                </div>
                <Button size="sm" variant="outline" onClick={() => onToggleSwap(row.id)}>
                  {edited ? (
                    <>
                      <RotateCcw className="h-3 w-3" /> Undo
                    </>
                  ) : (
                    <>
                      <ArrowLeftRight className="h-3 w-3" /> Swap
                    </>
                  )}
                </Button>
              </div>
            )
          })}
        </div>

        {editedRows.length > 0 && (
          <div className="rounded-[12px] border border-[var(--line)] bg-[var(--card)] p-3 shadow-[var(--sh-card)]">
            <div className="mb-1.5 text-[10px] font-bold tracking-[0.07em] text-[var(--fg-faint)] uppercase">
              Queued diff
            </div>
            <pre className="m-0 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-[var(--fg-dim)]">
              {`[canvas:${canvasId}]\n${diffLines}`}
            </pre>
          </div>
        )}
      </div>
    </aside>
  )
}
