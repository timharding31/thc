import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { describeEdit, queueEdit, type CanvasEdit } from "@thc/gen-ui/canvas"
import { decodeMessage, encodeMessage, foldTranscript, resolveToolCall, type CardAction, type TranscriptRow } from "@thc/gen-ui/protocol"
import type { ChoicePick } from "@thc/gen-ui/react"
import { Button, Pressable } from "@thc/ui"
import { ArrowDown, X } from "lucide-react"
import { useCallback, useMemo, useRef, useState } from "react"
import { useSearchParams } from "react-router"
import { ErrorNote } from "../components/Bits"
import { CanvasPane } from "../components/CanvasPane"
import { Cat } from "../components/cat/Cat"
import { Composer } from "../components/Composer"
import { ApprovalCard, ClarifyCard, type Question } from "../components/Prompts"
import { ThreadHeader } from "../components/ThreadHeader"
import { TurnView, UserBubble, type TurnContext } from "../components/Turns"
import { newId } from "../lib/actions"
import { accent } from "../lib/accent"
import { api, type ContextMessage, type FinishedRun } from "../lib/api"
import { keys, useBootstrap, useLiveRun, useMedia, usePersona, useStored, useThreads, useWhenVisible } from "../lib/hooks"
import { morphCanvas } from "../lib/morph"
import { closeNotifications } from "../lib/push"
import { buildTurns, rowsBeforeRun, turnUsage } from "../lib/transcript"
import { useStickToEnd } from "../lib/useStickToEnd"

const NO_ROWS: TranscriptRow[] = []
const NO_RUNS: FinishedRun[] = []
const NO_EDITS: CanvasEdit[] = []
const NO_PICKS: ChoicePick[] = []
const NO_SUGGESTIONS: string[] = []
const NONE: ReadonlySet<string> = new Set()

const asRow = (content: string, i: number): TranscriptRow => ({
  id: -1 - i, role: "user", content, tool_calls: null, tool_call_id: null, tool_name: null, timestamp: 0,
})

/** The clarify call Hermes is waiting on, with every question it asked. */
function openClarify(rows: TranscriptRow[]): { id: string; questions: Question[] } | null {
  const done = new Set(rows.map(r => r.tool_call_id))
  for (const row of rows.toReversed()) {
    for (const raw of row.tool_calls ?? []) {
      const call = resolveToolCall(raw)
      if (call.name !== "clarify" || done.has(call.id)) continue
      const { questions = [] } = (call.args ?? {}) as { questions?: { question?: string; choices?: unknown[]; multi_select?: boolean }[] }
      return {
        id: call.id,
        questions: questions.map(q => ({ question: q.question ?? "", choices: (q.choices ?? []).map(c => String(c).replace(/ \(Recommended\)$/, "")), multi: Boolean(q.multi_select) })),
      }
    }
  }
  return null
}

export function ThreadPage({ id }: { id: string }) {
  const client = useQueryClient()
  const desktop = useMedia("(min-width: 64rem)")
  const [params, setParams] = useSearchParams()
  const { data, error } = useQuery({
    queryKey: keys.thread(id),
    queryFn: () => api.thread(id),
    // The event stream drives updates. This only covers a missed event.
    refetchInterval: q => (q.state.data?.activeRun ? 5000 : false),
  })
  // The list already knows the title, so the header does not wait for the transcript.
  const listed = useThreads().data?.find(t => t.id === id)
  const run = data?.activeRun ?? null
  const rows = data?.messages ?? NO_ROWS
  const live = useLiveRun(id, run)
  const busy = Boolean(run && !live?.ended)
  const persona = usePersona(data?.thread.personaId)
  const canComplete = useBootstrap().data?.complete ?? false
  const composer = useRef<HTMLTextAreaElement>(null)
  const { scroller, content, away, onScroll, toEnd } = useStickToEnd(Boolean(data))

  const [draft, setDraft] = useStored(`thc.draft.${id}`, "")
  const [edits, setEdits] = useStored<CanvasEdit[]>(`thc.edits.${id}`, NO_EDITS)
  const [picks, setPicks] = useStored<ChoicePick[]>(`thc.picks.${id}`, NO_PICKS)
  const [outgoing, setOutgoing] = useState<string | null>(null)
  const [steers, setSteers] = useState<{ runId: string; content: string }[]>([])
  const [notice, setNotice] = useState<unknown>(null)

  const { before, during } = useMemo(() => {
    if (!run) return { before: rows, during: NO_ROWS }
    const split = rowsBeforeRun(rows, run)
    return split.saved ? { before: split.rows, during: rows.slice(split.rows.length) } : { before: [...rows, asRow(run.input, 0)], during: NO_ROWS }
  }, [rows, run])

  // Steers the agent has read are in the transcript. The rest are still on their way.
  const read = useMemo(() => during.filter(r => r.role === "user").map(r => decodeMessage(r.content ?? "")), [during])
  const waiting = useMemo(() => {
    const seen = read.map(r => encodeMessage(r.actions, r.text))
    return run ? steers.filter(s => s.runId === run.runId && !seen.includes(s.content)).map(s => s.content) : []
  }, [read, steers, run])

  // Fold what is on its way too, so a tap or an edit shows at once. `before` holds the run's input until Hermes saves it.
  const state = useMemo(() => foldTranscript([...before, ...during, ...[...waiting, ...(outgoing ? [outgoing] : [])].map(asRow)]), [before, during, waiting, outgoing])
  const pending = useMemo(
    () => new Set(waiting.flatMap(w => decodeMessage(w).actions).flatMap(a => ("action" in a && a.action === "assume" ? [`${a.element}/${a.item}`] : []))),
    [waiting],
  )
  const turns = useMemo(() => buildTurns(before), [before])
  const runs = data?.runs ?? NO_RUNS
  const usage = useMemo(() => turnUsage(before, turns, runs), [before, turns, runs])
  const clarify = useMemo(() => openClarify(during), [during])
  const context: ContextMessage[] = useMemo(
    () =>
      turns
        .map<ContextMessage | null>(t => {
          if (t.role === "user") return t.text.trim() ? { role: "user", text: t.text.trim().slice(0, 800) } : null
          const text = t.parts
            .filter(p => p.kind === "text")
            .map(p => p.text)
            .join("\n")
            .trim()
          return text ? { role: "assistant", text: text.slice(0, 800) } : null
        })
        .filter((m): m is ContextMessage => m !== null)
        .slice(-6),
    [turns],
  )
  const readOnly = data ? data.thread.source !== "app" : false
  const lastAssistantRowId = turns.at(-1)?.role === "agent" ? (before.at(-1)?.id ?? 0) : 0
  const suggestions = useQuery({
    queryKey: keys.suggestions(id, lastAssistantRowId),
    queryFn: () => api.suggestions(id),
    enabled: Boolean(data && canComplete && !busy && !readOnly && outgoing === null && lastAssistantRowId > 0),
    staleTime: Infinity,
    retry: false,
  })

  // The live run goes away once the transcript has its result, so keep its error.
  const ended = live?.ended ?? null
  const [handled, setHandled] = useState(ended)
  if (ended && ended !== handled) {
    setHandled(ended)
    if (ended.status === "failed") setNotice(ended.error ?? "The run failed")
    else if (ended.status === "interrupted") setNotice("Hermes restarted before this run finished")
  }

  const submit = useMutation({
    mutationFn: async (content: string) => {
      if (run && busy) {
        setSteers(s => [...s, { runId: run.runId, content }])
        await api.steer(run.runId, content)
      } else {
        setOutgoing(content)
        await api.send(id, content, newId(), canvasId ?? undefined)
        await client.invalidateQueries({ queryKey: keys.thread(id) })
      }
    },
    onMutate: () => setNotice(null),
    onError: (err, message) => {
      setSteers(s => s.filter(x => x.content !== message))
      setNotice(err)
      const { actions, text } = decodeMessage(message)
      const unsent = actions.filter((a): a is CanvasEdit => "canvas" in a)
      if (unsent.length) setEdits(unsent)
      const unsentPicks = actions.filter((a): a is ChoicePick => "action" in a && a.action === "choose")
      if (unsentPicks.length) setPicks([...picks, ...unsentPicks])
      if (text && !actions.some(a => "action" in a)) setDraft(text)
    },
    onSettled: () => setOutgoing(null),
  })
  const { mutate } = submit
  const send = (text: string) => {
    mutate(encodeMessage(edits, text))
    setDraft("")
    setEdits(NO_EDITS)
    toEnd()
  }
  const fillSuggestion = (text: string) => {
    setDraft(text)
    requestAnimationFrame(() => {
      const el = composer.current
      if (!el) return
      el.focus()
      el.setSelectionRange(text.length, text.length)
    })
  }

  // Reading a thread clears its unread dot, its inbox entries and its notification.
  const updatedAt = data?.thread.updatedAt
  const seen = useCallback(() => {
    if (!updatedAt) return
    void api
      .seen(id)
      .then(() => closeNotifications(n => n.url === `/t/${id}`))
      .catch(err => console.warn("mark seen failed", err))
  }, [id, updatedAt])
  useWhenVisible(seen)

  const canvases = state.canvasOrder.map(c => state.canvases[c])
  const [closed, setClosed] = useState(false)
  const wanted = params.get("canvas")
  const newest = canvases.at(-1)?.id
  const canvasId = canvases.length ? (canvases.some(c => c.id === wanted) ? wanted : desktop && !closed ? newest : null) : null
  const selectCanvas = useCallback((canvas: string) => setParams({ canvas }, { replace: desktop }), [setParams, desktop])
  // On a phone the canvas covers the thread, so its row grows into it. On a desktop it opens beside the thread.
  const openCanvas = useCallback(
    (canvas: string) => (desktop ? selectCanvas(canvas) : morphCanvas(canvas, () => selectCanvas(canvas))),
    [desktop, selectCanvas],
  )
  const closeCanvas = () => {
    const close = () => {
      setClosed(true)
      setParams({}, { replace: true })
    }
    if (desktop || !canvasId) close()
    else morphCanvas(canvasId, close)
  }

  const onAction = useCallback(
    (actions: CardAction[], summary: string) => {
      mutate(encodeMessage(actions, summary))
      setPicks(picks.filter(p => !actions.some(a => a.card === p.card && a.element === p.element)))
    },
    [mutate, picks, setPicks],
  )
  // A card that arrives later is new, and the cat deals it.
  const [settled, setSettled] = useState<ReadonlySet<string> | null>(null)
  if (data && !settled) setSettled(new Set(Object.keys(state.cards)))
  const cardsBusy = busy || outgoing !== null
  const ctx: TurnContext = useMemo(
    () => ({ state, busy: cardsBusy, pending, settled: settled ?? NONE, picks, onPicks: setPicks, onAction, onOpenCanvas: openCanvas }),
    [state, cardsBusy, pending, settled, picks, setPicks, onAction, openCanvas],
  )

  if (!data) {
    return (
      <div className="flex h-full min-w-0 flex-1 flex-col">
        {listed && <ThreadHeader thread={listed} onError={setNotice} />}
        <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-5"><ErrorNote error={error} /></div>
      </div>
    )
  }
  const approvals = run?.prompts.filter(p => p.kind === "approval") ?? []
  const question = run?.prompts.find(p => p.kind === "clarify") ?? null
  const working = busy || outgoing !== null
  const mood = !working ? "gone" : approvals.length || question || clarify ? "needs" : "working"
  const optimistic = outgoing === null ? null : decodeMessage(outgoing)
  const pills = !busy && outgoing === null && !draft.trim() ? (suggestions.data ?? NO_SUGGESTIONS) : NO_SUGGESTIONS

  return (
    <>
      <div {...accent(persona?.look.color)} className={`flex h-full min-w-0 flex-1 flex-col ${canvasId ? "lg:max-w-176" : ""}`}>
        <ThreadHeader thread={data.thread} onError={setNotice} onCanvas={newest && !canvasId ? () => openCanvas(newest) : undefined} />
        <div style={{ viewTransitionName: "thread-body" }} className="relative min-h-0 flex-1">
          <div
            ref={scroller}
            className="h-full overflow-y-auto overscroll-contain"
            onScroll={onScroll}
          >
            <main ref={content} className="mx-auto grid max-w-2xl gap-6 px-4 py-5 [&>*]:min-w-0">
              {turns.map(t => <TurnView key={t.key} turn={t} ctx={ctx} usage={usage.get(t.key)} />)}
              {run && live && (live.turn.parts.length > 0 || live.turn.steps.length > 0) && <TurnView key={run.runId} turn={live.turn} ctx={ctx} running={busy} />}
              {read.map((r, i) => <UserBubble key={i} text={r.text} actions={r.actions} state={state} />)}
              {waiting.map(w => {
                const { text, actions } = decodeMessage(w)
                return <UserBubble key={w} text={text} actions={actions} state={state} waiting />
              })}
              {busy && approvals.map(p => <ApprovalCard key={p.prompt_id} runId={run!.runId} prompt={p} />)}
              {busy && (question || clarify) && <ClarifyCard key={clarify?.id ?? "clarify"} runId={run!.runId} prompt={question} questions={clarify?.questions ?? []} />}
              {optimistic && <UserBubble text={optimistic.text} actions={optimistic.actions} state={state} waiting />}
              {/* Keeps the end of the text clear of the cat on the message box. */}
              {working && <div role="status" className="h-12"><span className="sr-only">Working</span></div>}
              <ErrorNote error={notice ?? error} />
            </main>
          </div>
          {away && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full shadow-float">
              <Button size="icon" shape="pill" aria-label="Jump to latest" onClick={toEnd}>
                <ArrowDown className="size-4" />
              </Button>
            </div>
          )}
        </div>
        {readOnly ? (
          <p className="border-t border-line px-4 pt-3 pb-safe-3 text-center text-sm text-dim">Reply in Signal</p>
        ) : (
          <div className="mx-auto w-full max-w-2xl shrink-0 px-3 pt-2 pb-safe-3">
            {edits.length > 0 && (
              <ul aria-label="Unsent canvas edits" className={`mb-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto ${working ? "pr-32" : ""}`}>
                {edits.map((e, i) => (
                  <li key={i} className="flex max-w-full items-center rounded-full bg-warning-bg pl-3 text-compact text-warning">
                    <span className="truncate">{describeEdit(e, state.canvases[e.canvas])}</span>
                    <Button size="icon" shape="pill" variant="ghost" aria-label="Undo edit" className="size-7!" onClick={() => setEdits(edits.toSpliced(i, 1))}>
                      <X className="size-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {pills.length > 0 && (
              <div role="group" aria-label="Suggested replies" style={{ scrollbarWidth: "none" }} className="-mx-1 mb-2 flex gap-1.5 overflow-x-auto p-1 sm:flex-wrap">
                {pills.map(s => (
                  <Pressable
                    key={s}
                    onClick={() => fillSuggestion(s)}
                    className="shrink-0 rounded-full border border-line-strong bg-card px-3 py-1.5 text-compact font-medium text-strong hover:bg-wash pointer-coarse:py-2"
                  >
                    {s}
                  </Pressable>
                ))}
              </div>
            )}
            <Composer
              ref={composer}
              value={draft}
              onChange={setDraft}
              onSend={send}
              onStop={busy ? () => void api.stop(run!.runId).catch(setNotice) : undefined}
              disabled={outgoing !== null}
              canSendEmpty={edits.length > 0}
              context={context}
              personaId={persona?.id}
              perch={persona && <Cat look={persona.look} mood={mood} className="mt-4 size-24" />}
              placeholder={busy ? "Steer" : `Message ${persona?.name ?? "Hermes"}`}
            />
          </div>
        )}
      </div>
      {canvasId && (
        <div {...accent(persona?.look.color)} className="fixed inset-0 z-30 lg:static lg:z-auto lg:min-w-104 lg:flex-1 lg:border-l lg:border-line">
          <CanvasPane
            canvases={canvases}
            activeId={canvasId}
            onSelect={selectCanvas}
            edits={edits}
            onEdit={e => setEdits(queueEdit(edits, e))}
            onDiscard={() => setEdits(edits.filter(e => e.canvas !== canvasId))}
            onClose={closeCanvas}
            readOnly={readOnly}
          />
        </div>
      )}
    </>
  )
}
