import { useState } from "react"
import { ChevronDown, ChevronRight, GitFork, PanelRight, ArrowUp, Check } from "lucide-react"
import { Badge, Button, Sheet } from "@thc/ui"
import type { ClarifySlot, Message, Persona, Thread } from "../types"

export function ThreadView({
  thread,
  persona,
  showCanvas,
  onToggleCanvas,
  onFork,
  onSend,
  onApprove,
  onFillClarifySlot,
  onToggleAssumption,
  queuedDiffCount,
}: {
  thread: Thread
  persona: Persona
  showCanvas: boolean
  onToggleCanvas: () => void
  onFork: () => void
  onSend: (text: string) => void
  onApprove: (msgId: string, choice: "once" | "session" | "denied") => void
  onFillClarifySlot: (msgId: string, slotId: string, value: string) => void
  onToggleAssumption: (msgId: string, assumptionId: string) => void
  queuedDiffCount: number
}) {
  const [draft, setDraft] = useState("")
  const [expandedRuns, setExpandedRuns] = useState<Record<string, boolean>>({})
  const [activeClarify, setActiveClarify] = useState<{ msgId: string; slot: ClarifySlot } | null>(null)

  const submit = () => {
    const text = draft.trim()
    if (!text) return
    onSend(text)
    setDraft("")
  }

  return (
    <main className="flex h-dvh min-w-0 flex-1 flex-col bg-[var(--bg)]">
      {/* Header */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-[var(--line)] px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src={persona.avatar}
            alt={persona.name}
            className="h-6.5 w-6.5 rounded-full border border-[var(--line-strong)] object-cover"
          />
          <h1 className="truncate text-sm font-bold text-[var(--fg-strong)]">{thread.title}</h1>
          {thread.forkedFrom && <Badge tone="purple">Forked</Badge>}
          <span className="hidden font-mono text-[11px] text-[var(--fg-faint)] sm:inline">
            {thread.model}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={onFork}>
            <GitFork className="h-3.5 w-3.5" /> Fork
          </Button>
          {thread.canvas && (
            <Button
              size="sm"
              variant={showCanvas ? "primary" : "outline"}
              onClick={onToggleCanvas}
            >
              <PanelRight className="h-3.5 w-3.5" /> Canvas
            </Button>
          )}
        </div>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-5 py-5">
        <div className="mx-auto flex max-w-2xl flex-col gap-5">
          {thread.messages.map(msg => (
            <MessageBlock
              key={msg.id}
              msg={msg}
              expanded={Boolean(expandedRuns[msg.id])}
              onToggleExpand={() =>
                setExpandedRuns(prev => ({ ...prev, [msg.id]: !prev[msg.id] }))
              }
              onApprove={choice => onApprove(msg.id, choice)}
              onOpenSlot={slot => setActiveClarify({ msgId: msg.id, slot })}
              onToggleAssumption={aid => onToggleAssumption(msg.id, aid)}
            />
          ))}
        </div>
      </div>

      {/* Composer */}
      <div className="shrink-0 border-t border-[var(--line)] px-5 py-3.5">
        <div className="mx-auto flex max-w-2xl items-center gap-2 rounded-[16px] border border-[var(--line-strong)] bg-[var(--card)] px-3.5 py-2 shadow-[var(--sh-card)] focus-within:border-[var(--focus)]">
          <input
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault()
                submit()
              }
            }}
            placeholder={`Message ${persona.name}…`}
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-[var(--fg-strong)] placeholder:text-[var(--fg-faint)] focus:outline-none"
          />
          {queuedDiffCount > 0 && (
            <Badge tone="warning">
              +{queuedDiffCount} canvas {queuedDiffCount === 1 ? "diff" : "diffs"}
            </Badge>
          )}
          <Button variant="primary" size="icon" aria-label="Send" onClick={submit} disabled={!draft.trim()}>
            <ArrowUp className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Stock clarify rendered in a Base UI Sheet (mobile bottom sheet / desktop dialog) */}
      <Sheet
        open={Boolean(activeClarify)}
        onOpenChange={open => {
          if (!open) setActiveClarify(null)
        }}
        title={activeClarify ? activeClarify.slot.label : ""}
      >
        {activeClarify && (
          <div className="flex flex-col gap-2">
            {activeClarify.slot.choices.map(choice => {
              const picked = activeClarify.slot.value === choice
              return (
                <button
                  key={choice}
                  type="button"
                  onClick={() => {
                    onFillClarifySlot(activeClarify.msgId, activeClarify.slot.id, choice)
                    setActiveClarify(null)
                  }}
                  className={`flex h-11 w-full cursor-pointer items-center justify-between rounded-[10px] border px-3.5 text-[13.5px] transition-colors duration-120 ${
                    picked
                      ? "border-[var(--brand)] bg-[var(--wash)] font-semibold text-[var(--fg-strong)]"
                      : "border-[var(--line)] bg-[var(--card)] text-[var(--fg)] hover:border-[var(--line-strong)]"
                  }`}
                >
                  <span>{choice}</span>
                  {picked && <Check className="h-4 w-4 text-[var(--brand-text)]" />}
                </button>
              )
            })}
          </div>
        )}
      </Sheet>
    </main>
  )
}

function MessageBlock({
  msg,
  expanded,
  onToggleExpand,
  onApprove,
  onOpenSlot,
  onToggleAssumption,
}: {
  msg: Message
  expanded: boolean
  onToggleExpand: () => void
  onApprove: (choice: "once" | "session" | "denied") => void
  onOpenSlot: (slot: ClarifySlot) => void
  onToggleAssumption: (id: string) => void
}) {
  if (msg.role === "user") {
    return (
      <div className="self-end rounded-[16px] rounded-br-[4px] border border-[var(--line-strong)] bg-[var(--card-elev)] px-3.5 py-2.5 text-[13.5px] text-[var(--fg-strong)] shadow-[var(--sh-card)] max-w-[82%]">
        {msg.text}
      </div>
    )
  }

  const totalMs = msg.tools?.reduce((acc, t) => acc + t.durationMs, 0) ?? 0
  const hasPendingSteer = msg.assumptions?.some(a => a.state === "pending")

  return (
    <div className="flex flex-col gap-3">
      {/* AssumptionStrip with explicit applied/pending steer state */}
      {msg.assumptions && msg.assumptions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {msg.assumptions.map(a => (
            <button
              key={a.id}
              type="button"
              onClick={() => onToggleAssumption(a.id)}
              className={`inline-flex h-6.5 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors duration-120 ${
                a.state === "pending"
                  ? "border-[var(--warning)] bg-[var(--warning-bg)] text-[var(--warning)]"
                  : "border-[var(--line-strong)] bg-[var(--card)] text-[var(--fg-dim)] hover:text-[var(--fg-strong)]"
              }`}
            >
              <span>{a.label}</span>
              {a.state === "pending" && <span className="font-mono text-[10px]">pending</span>}
            </button>
          ))}
          {hasPendingSteer && <Badge tone="warning">Steer queued</Badge>}
        </div>
      )}

      {/* Quiet-by-default Run Inspector */}
      {msg.tools && msg.tools.length > 0 && (
        <div className="self-start">
          <button
            type="button"
            onClick={onToggleExpand}
            className="inline-flex cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--line)] bg-[var(--bg-subtle)] px-2.5 py-1 font-mono text-[11.5px] text-[var(--fg-dim)] transition-colors hover:border-[var(--line-strong)] hover:text-[var(--fg-strong)]"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
            <span>
              {msg.tools.length} {msg.tools.length === 1 ? "tool" : "tools"} · {(totalMs / 1000).toFixed(1)}s
            </span>
            {msg.tokens && <span className="text-[var(--fg-faint)]">· {msg.tokens.toLocaleString()} tok</span>}
            {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>

          {expanded && (
            <div className="mt-2 min-w-[380px] overflow-hidden rounded-[12px] border border-[var(--line)] bg-[var(--card)] shadow-[var(--sh-card)]">
              {msg.tools.map(t => (
                <div
                  key={t.id}
                  className="grid grid-cols-[10px_140px_1fr_54px] items-center gap-2.5 border-b border-[var(--line)] px-3 py-2 text-xs last:border-b-0"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      t.kind === "genui" ? "bg-[var(--purple)]" : "bg-[var(--success)]"
                    }`}
                  />
                  <span className="font-mono font-medium text-[var(--fg-strong)]">{t.tool}</span>
                  <span className="truncate text-[var(--fg-dim)]">{t.preview}</span>
                  <span className="text-right font-mono text-[11px] text-[var(--fg-faint)]">
                    {t.durationMs >= 1000 ? `${(t.durationMs / 1000).toFixed(1)}s` : `${t.durationMs}ms`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Assistant prose */}
      <div className="text-[14px] leading-relaxed text-[var(--fg)]">{msg.text}</div>

      {/* Stock clarify rendered as Leaving Blanks */}
      {msg.clarify && (
        <div className="rounded-[12px] border border-[var(--line-strong)] bg-[var(--card)] px-4 py-3 text-[14px] leading-8 text-[var(--fg)] shadow-[var(--sh-card)]">
          {msg.clarify.templateBefore}{" "}
          {msg.clarify.slots.map((slot, idx) => (
            <span key={slot.id}>
              {idx > 0 && " and "}
              <button
                type="button"
                onClick={() => onOpenSlot(slot)}
                className={`inline-flex cursor-pointer items-center rounded-[6px] border-b-2 border-[var(--brand)] px-2 py-0.5 text-[13.5px] font-semibold transition-colors ${
                  slot.value
                    ? "bg-[var(--wash)] text-[color:var(--brand-text)]"
                    : "bg-[var(--need-bg)] border-[var(--need)] text-[color:var(--need)]"
                }`}
              >
                {slot.value ?? slot.label}
              </button>
            </span>
          ))}
          {msg.clarify.resumed && (
            <span className="ml-2">
              <Badge tone="success">Resumed</Badge>
            </span>
          )}
        </div>
      )}

      {/* Native /approval card */}
      {msg.approval && (
        <div className="flex flex-col gap-3 rounded-[14px] border border-[var(--line-strong)] bg-[var(--card)] p-4 shadow-[var(--sh-card)]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13.5px] font-bold text-[var(--fg-strong)]">{msg.approval.reason}</div>
              <div className="mt-1 font-mono text-xs text-[var(--fg-dim)]">{msg.approval.command}</div>
            </div>
            {msg.approval.status !== "pending" && (
              <Badge tone={msg.approval.status === "denied" ? "need" : "success"}>
                {msg.approval.status}
              </Badge>
            )}
          </div>
          {msg.approval.status === "pending" && (
            <div className="flex items-center justify-end gap-2">
              <Button size="sm" variant="danger" onClick={() => onApprove("denied")}>
                Deny
              </Button>
              <Button size="sm" variant="outline" onClick={() => onApprove("session")}>
                Session
              </Button>
              <Button size="sm" variant="primary" onClick={() => onApprove("once")}>
                Once
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
