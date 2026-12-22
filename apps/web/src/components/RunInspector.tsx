import { Pressable } from "@thc/ui"
import { ChevronRight } from "lucide-react"
import { useState } from "react"
import { duration, tokens, toolLabel, type Step, type Usage } from "../lib/transcript"

const DOT: Record<Step["status"], string> = { running: "animate-pulse bg-brand", done: "bg-success", error: "bg-danger" }

/** One quiet line per turn. It opens into the full list of steps. */
export function RunInspector({ steps, running, usage }: { steps: Step[]; running: boolean; usage?: Usage }) {
  const [open, setOpen] = useState(false)
  if (!steps.length) return null
  const total = steps.reduce((sum, s) => sum + (s.seconds ?? 0), 0)
  const errors = steps.filter(s => s.status === "error").length
  const current = running ? steps.findLast(s => s.status === "running") : undefined
  return (
    <div>
      <Pressable
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="-ml-2 flex max-w-full items-center gap-2 rounded-md px-2 py-1 text-compact text-dim hover:bg-wash pointer-coarse:py-2"
      >
        <ChevronRight className={`size-3.5 shrink-0 transition-transform duration-150 ease-snappy ${open ? "rotate-90" : ""}`} />
        {current ? (
          <span className="truncate"><span className="font-medium text-strong first-letter:uppercase">{toolLabel(current.name)}</span> {current.preview}</span>
        ) : (
          <span className="tabular-nums">
            {steps.length} {steps.length === 1 ? "step" : "steps"} · {duration(total)}
            {errors > 0 && <span className="text-danger"> · {errors} failed</span>}
          </span>
        )}
      </Pressable>
      {open && (
        <ol className="mt-1.5 divide-y divide-line rounded-lg border border-line bg-card">
          {steps.map(step => (
            <li key={step.id} className="flex items-baseline gap-2.5 px-3.5 py-2 text-compact">
              <span className={`size-1.5 shrink-0 -translate-y-0.5 rounded-full ${DOT[step.status]}`}><span className="sr-only">{step.status}</span></span>
              <span className="shrink-0 font-medium text-strong">{toolLabel(step.name)}</span>
              <span className="min-w-0 flex-1 font-mono text-xs break-all text-dim">{step.preview}</span>
              {step.seconds !== null && <span className="shrink-0 text-xs text-faint tabular-nums">{duration(step.seconds)}</span>}
            </li>
          ))}
          {usage && <li className="px-3.5 py-2 text-xs text-faint tabular-nums">{tokens(usage.input)} in · {tokens(usage.output)} out</li>}
        </ol>
      )}
    </div>
  )
}
