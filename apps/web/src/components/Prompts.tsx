import { useMutation } from "@tanstack/react-query"
import { Button, Input, Pressable, Sheet } from "@thc/ui"
import { Check } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { api, type Prompt } from "../lib/api"
import { ErrorNote } from "./Bits"

const APPROVE: Record<string, string> = { once: "Allow once", session: "Allow in this thread", always: "Always allow" }

/** `bare` drops the frame, for use inside another card. */
const frame = (bare: boolean) => (bare ? "" : "rounded-lg border border-need bg-card p-4 shadow-card")

export function ApprovalCard({ runId, prompt, bare = false }: { runId: string; prompt: Prompt; bare?: boolean }) {
  const answer = useMutation({ mutationFn: (value: string) => api.answer(runId, prompt, value) })
  const locked = answer.isPending || answer.isSuccess
  return (
    <div className={frame(bare)}>
      <div className="font-semibold text-strong">Allow this command?</div>
      {prompt.description && <p className="mt-0.5 text-sm text-dim first-letter:uppercase">{prompt.description}</p>}
      <pre className="mt-2.5 max-h-48 overflow-auto rounded-md bg-bg px-3 py-2.5 font-mono text-compact break-all whitespace-pre-wrap text-strong">{prompt.command}</pre>
      <div className="mt-3 flex flex-wrap gap-2">
        {prompt.choices
          .filter(c => c !== "deny")
          .map(c => (
            <Button key={c} variant={c === "once" ? "primary" : "outline"} disabled={locked} onClick={() => answer.mutate(c)}>
              {APPROVE[c] ?? c}
            </Button>
          ))}
        <Button variant="danger" disabled={locked} onClick={() => answer.mutate("deny")}>Deny</Button>
      </div>
      {answer.error && <div className="mt-3"><ErrorNote error={answer.error} /></div>}
    </div>
  )
}

export interface Question {
  question: string
  choices: string[]
  multi: boolean
}

const SKIP = ""
const plain = (s: string) => s.replace(/ \(Recommended\)$/, "")

export function questionOf(prompt: Prompt): Question {
  return {
    question: (prompt.question ?? "").replace(/\nReply "skip" to skip this question\.$/, ""),
    choices: prompt.choices.map(plain),
    multi: Boolean(prompt.multi_select),
  }
}

/**
 * Hermes asks one question at a time, but the tool call lists them all. This shows every blank at once
 * and hands over each answer when Hermes reaches that question.
 */
export function ClarifyCard({ runId, prompt, questions, bare = false }: { runId: string; prompt: Prompt | null; questions: Question[]; bare?: boolean }) {
  // Between two questions there is no open prompt. Keep the last one, so the answers survive.
  const [last, setLast] = useState(prompt)
  if (prompt && prompt.prompt_id !== last?.prompt_id) setLast(prompt)
  const current: Question = last ? questionOf(last) : (questions[0] ?? { question: "", choices: [], multi: false })
  const all = questions.some(q => q.question === current.question) ? questions : [current]
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [sent, setSent] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const delivered = useRef(new Set<string>())
  const answer = useMutation({
    mutationFn: ({ p, value }: { p: Prompt; value: string }) => api.answer(runId, p, value),
    onError: (_, { p }) => {
      delivered.current.delete(p.prompt_id)
      setSent(false)
    },
  })
  const { mutate } = answer

  // Questions Hermes has already moved past cannot be changed.
  const from = all.findIndex(q => q.question === current.question)
  const ready = all.every((q, i) => i < from || answers[q.question] !== undefined)
  const value = answers[current.question]

  useEffect(() => {
    if (!sent || !prompt || value === undefined || delivered.current.has(prompt.prompt_id)) return
    delivered.current.add(prompt.prompt_id)
    mutate({ p: prompt, value })
  }, [sent, value, prompt, mutate])

  const active = all.find(q => q.question === open)
  const fill = (question: string, next: string) => {
    const merged = { ...answers, [question]: next }
    setAnswers(merged)
    const following = all.find((q, i) => i >= from && merged[q.question] === undefined)
    setOpen(following?.question ?? null)
    if (all.length === 1) setSent(true)
  }

  return (
    <div className={frame(bare)}>
      <div className="grid gap-3">
        {all.map((q, i) => {
          const filled = answers[q.question]
          return (
            <div key={q.question} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-reading text-fg">
              <span>{q.question}</span>
              <Pressable
                disabled={sent || i < from}
                onClick={() => setOpen(q.question)}
                className={`rounded-md border-b-2 px-2.5 py-1 font-semibold pointer-coarse:py-2 ${filled === undefined && i >= from ? "border-need bg-need-bg text-need" : "border-brand bg-wash text-brand-text"}`}
              >
                {i < from && filled === undefined ? "Answered" : filled === SKIP ? "Skipped" : (filled ?? "Choose")}
              </Pressable>
            </div>
          )
        })}
      </div>
      {all.length > 1 && (
        <Button variant="primary" className="mt-4" disabled={!ready || sent} onClick={() => setSent(true)}>Send answers</Button>
      )}
      {answer.error && <div className="mt-3"><ErrorNote error={answer.error} /></div>}
      <Sheet
        open={Boolean(active)}
        onOpenChange={o => !o && setOpen(null)}
        title={active?.question ?? ""}
        aside={all.length > 1 && active ? <span className="text-xs text-dim tabular-nums">{all.indexOf(active) + 1} of {all.length}</span> : null}
      >
        {active && <Picker key={active.question} question={active} initial={answers[active.question]} onPick={v => fill(active.question, v)} />}
      </Sheet>
    </div>
  )
}

function Picker({ question, initial, onPick }: { question: Question; initial: string | undefined; onPick: (value: string) => void }) {
  const before = initial ? (question.multi ? initial.split(", ") : [initial]) : []
  const [picked, setPicked] = useState(before.filter(v => question.choices.includes(v)))
  const [other, setOther] = useState(before.filter(v => !question.choices.includes(v)).join(", "))
  const custom = other.trim()
  return (
    <form
      className="grid gap-2 pt-1"
      onSubmit={e => {
        e.preventDefault()
        const value = question.multi ? [...picked, custom].filter(Boolean).join(", ") : custom
        if (value) onPick(value)
      }}
    >
      {question.choices.map(choice => {
        const on = picked.includes(choice)
        return (
          <Pressable
            key={choice}
            aria-pressed={on}
            onClick={() => (question.multi ? setPicked(p => (on ? p.filter(x => x !== choice) : [...p, choice])) : onPick(choice))}
            className={`flex min-h-12 items-center justify-between rounded-md border px-4 py-2 text-reading font-medium text-strong ${on ? "border-brand bg-wash-strong" : "border-line-strong bg-card hover:bg-wash"}`}
          >
            {choice}
            {on && <Check className="size-4 text-brand-text" />}
          </Pressable>
        )
      })}
      <Input aria-label="Other answer" placeholder={question.choices.length ? "Something else" : "Your answer"} value={other} onChange={e => setOther(e.target.value)} />
      <div className="mt-1 flex gap-2">
        <Button className="flex-1" onClick={() => onPick(SKIP)}>Skip</Button>
        <Button type="submit" variant="primary" className="flex-1" disabled={!custom && !(question.multi && picked.length)}>Done</Button>
      </div>
    </form>
  )
}
