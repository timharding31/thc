import type { CanvasEdit } from "@thc/gen-ui/canvas"
import { describeEdit } from "@thc/gen-ui/canvas"
import type { CardAction, TranscriptState, UserAction } from "@thc/gen-ui/protocol"
import { GenUi, type ChoicePick } from "@thc/gen-ui/react"
import { Lightbox, Pressable } from "@thc/ui"
import { PanelRight } from "lucide-react"
import { memo } from "react"
import { splitMedia, type ClarifyAnswer, type Part, type Turn, type Usage } from "../lib/transcript"
import { Deal } from "./Deal"
import { Markdown, Media, mediaPictures } from "./Markdown"
import { RunInspector } from "./RunInspector"

export interface TurnContext {
  state: TranscriptState
  busy: boolean
  pending: ReadonlySet<string>
  /** Cards that were there when the thread opened. */
  settled: ReadonlySet<string>
  picks: ChoicePick[]
  onPicks: (picks: ChoicePick[]) => void
  onAction: (actions: CardAction[], summary: string) => void
  onOpenCanvas: (id: string) => void
}

const isEdit = (a: UserAction): a is CanvasEdit => "canvas" in a

export function UserBubble({ text, actions, state, waiting = false }: { text: string; actions: UserAction[]; state: TranscriptState; waiting?: boolean }) {
  const edits = actions.filter(isEdit)
  const parts = splitMedia(text)
  const { pictures, indexes } = mediaPictures(parts)
  const body = (
    <div className="grid gap-2 [&>*]:min-w-0">
      {parts.map((part, i) =>
        part.kind === "media" ? (
          <Media key={i} path={part.path} lightboxIndex={indexes.get(i)} />
        ) : (
          <span key={i} className="break-words whitespace-pre-wrap">{part.text.trim()}</span>
        ),
      )}
    </div>
  )
  return (
    <div className={`ml-auto w-fit max-w-5/6 rounded-xl rounded-br-sm border border-line bg-raised px-4 py-2.5 text-reading leading-6 text-strong ${waiting ? "opacity-65" : ""}`}>
      {edits.length > 0 && (
        <ul className={`text-compact text-dim ${text.trim() ? "mb-1.5 border-b border-line pb-1.5" : ""}`}>
          {edits.map((e, i) => <li key={i} className="break-words">{describeEdit(e, state.canvases[e.canvas])}</li>)}
        </ul>
      )}
      {pictures.length > 0 ? <Lightbox pictures={pictures} label="Message images">{body}</Lightbox> : body}
    </div>
  )
}

function Answers({ answers }: { answers: ClarifyAnswer[] }) {
  return (
    <dl className="grid gap-1.5 text-sm">
      {answers.map((a, i) => (
        <div key={i} className="flex flex-wrap items-baseline gap-x-2">
          <dt className="text-dim">{a.question}</dt>
          <dd className="font-semibold text-strong">{a.answer || "Skipped"}</dd>
        </div>
      ))}
    </dl>
  )
}

function PartView({ part, ctx, running }: { part: Part; ctx: TurnContext; running: boolean }) {
  switch (part.kind) {
    case "text":
      return <Markdown text={part.text} />
    case "steer":
      return <UserBubble text={part.text} actions={part.actions} state={ctx.state} />
    case "answers":
      return part.answers.some(a => a.answer !== null) ? <Answers answers={part.answers} /> : null
    case "card": {
      const card = ctx.state.cards[part.callId]
      return card ? (
        <Deal fresh={running && !ctx.settled.has(part.callId)}>
          <GenUi cardId={part.callId} state={card} busy={ctx.busy} pending={ctx.pending} picks={ctx.picks} onPicks={ctx.onPicks} onAction={ctx.onAction} />
        </Deal>
      ) : null
    }
    case "canvas": {
      const canvas = ctx.state.canvases[ctx.state.canvasCalls[part.callId]]
      return canvas ? (
        <Pressable
          data-canvas-row={canvas.id}
          data-morph="canvas"
          onClick={() => ctx.onOpenCanvas(canvas.id)}
          className="flex w-full items-center gap-3 rounded-lg border border-line bg-card px-4 py-3 shadow-card hover:border-line-strong sm:w-fit sm:min-w-72"
        >
          <PanelRight className="size-4 text-brand-text" />
          <span data-morph="canvas-title" className="min-w-0 flex-1 truncate text-sm font-semibold text-strong">{canvas.title}</span>
        </Pressable>
      ) : null
    }
  }
}

export const TurnView = memo(function TurnView({ turn, ctx, running = false, usage }: { turn: Turn; ctx: TurnContext; running?: boolean; usage?: Usage }) {
  if (turn.role === "user") return <UserBubble text={turn.text} actions={turn.actions} state={ctx.state} />
  return (
    <div className="grid gap-3 [&>*]:min-w-0">
      <RunInspector steps={turn.steps} running={running} usage={usage} />
      {turn.parts.map(p => <PartView key={p.key} part={p} ctx={ctx} running={running} />)}
    </div>
  )
})
