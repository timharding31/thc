import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { decodeMessage } from "@thc/gen-ui/protocol"
import { Button } from "@thc/ui"
import { Pause, Play } from "lucide-react"
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { CanvasPane } from "../components/CanvasPane"
import { Cat } from "../components/cat/Cat"
import { Composer } from "../components/Composer"
import { SectionTitle } from "../components/Bits"
import { ThreadHeader } from "../components/ThreadHeader"
import { TurnView, UserBubble, type TurnContext } from "../components/Turns"
import { keys, useMedia } from "../lib/hooks"
import { DEMO_AGENT, DEMO_END, DEMO_PERSONAS, DEMO_RECENT, DEMO_THREAD, demoFrame, demoThread } from "../lib/liveDemo"
import { useStickToEnd } from "../lib/useStickToEnd"
import { AgentCard, RecentThreads } from "./HomePage"

const TICK_MS = 50
const NONE: ReadonlySet<string> = new Set()
const noop = () => {}

// Its own cache, so the app's components show the demo's agents. Nothing in the demo asks the server.
const client = new QueryClient({ defaultOptions: { queries: { enabled: false, gcTime: Infinity } } })
client.setQueryData(keys.bootstrap, { personas: DEMO_PERSONAS, pushKey: "", hermesReachable: true, uploads: true, complete: false })

type Frame = ReturnType<typeof demoFrame>

export function LiveDemoPage() {
  const desktop = useMedia("(min-width: 64rem)")
  const [t, setT] = useState(0)
  const [started, setStarted] = useState(false)
  const playing = started && t < DEMO_END
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => setT(now => Math.min(now + TICK_MS, DEMO_END)), TICK_MS)
    return () => clearInterval(timer)
  }, [playing])
  const frame = demoFrame(t, desktop)
  const toggle = () => {
    if (t >= DEMO_END) setT(0)
    setStarted(!playing)
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line bg-subtle px-4 pt-safe">
        <h1 className="min-w-0 flex-1 truncate text-base font-bold text-strong">Live demo</h1>
        <Button variant="primary" onClick={toggle}>
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
          {playing ? "Pause" : "Play"}
        </Button>
      </header>
      <QueryClientProvider client={client}>
        <div inert className="relative flex min-h-0 flex-1">
          {frame.inThread ? <DemoThread frame={frame} /> : <DemoHome frame={frame} />}
          <Pointer tap={frame.tap} pressed={frame.tap !== undefined && t >= frame.tap.at - 150} />
        </div>
      </QueryClientProvider>
    </div>
  )
}

function DemoHome({ frame }: { frame: Frame }) {
  const agent = DEMO_PERSONAS.find(p => p.id === frame.agentId)!
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-2xl gap-6 px-4 py-5 [&>*]:min-w-0">
          <section>
            <SectionTitle>Agents</SectionTitle>
            <div className="grid grid-cols-3 gap-2.5 pt-7">
              {DEMO_PERSONAS.map(p => <AgentCard key={p.id} persona={p} mood="idle" on={p === agent} onClick={noop} onEdit={noop} />)}
            </div>
          </section>
          <RecentThreads threads={DEMO_RECENT} onSearch={noop} />
        </div>
      </main>
      <div className="mx-auto w-full max-w-2xl shrink-0 px-3 pt-2 pb-safe-3">
        <Composer value={frame.draft} onChange={noop} onSend={noop} placeholder={`Message ${agent.name}`} />
      </div>
    </div>
  )
}

function DemoThread({ frame }: { frame: Frame }) {
  const touch = useMedia("(pointer: coarse)")
  const { scroller, content, onScroll } = useStickToEnd(true)
  const { asked, replies, state, busy } = useMemo(() => demoThread(frame.seen), [frame.seen])
  const ctx: TurnContext = useMemo(
    () => ({ state, busy, pending: NONE, settled: NONE, picks: [], onPicks: noop, onAction: noop, onOpenCanvas: noop }),
    [state, busy],
  )
  const canvases = state.canvasOrder.map(id => state.canvases[id])
  return (
    <>
      <div className={`flex min-w-0 flex-1 flex-col ${frame.canvasOpen ? "lg:max-w-176" : ""}`}>
        <ThreadHeader thread={DEMO_THREAD} onError={noop} onCanvas={canvases.length && !frame.canvasOpen ? noop : undefined} />
        <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
          <main ref={content} className="mx-auto grid max-w-2xl gap-6 px-4 py-5 [&>*]:min-w-0">
            {asked.map((row, i) => (
              <Fragment key={row.id}>
                <UserBubble {...decodeMessage(row.content ?? "")} state={state} />
                <TurnView turn={replies[i].turn} ctx={ctx} running={!replies[i].ended} />
              </Fragment>
            ))}
            {/* Keeps the end of the text clear of the cat on the message box. */}
            {busy && <div className="h-12" />}
          </main>
        </div>
        <div className="mx-auto w-full max-w-2xl shrink-0 px-3 pt-2 pb-safe-3">
          {frame.accepting && (
            <div className="mb-2 flex">
              <kbd className="rounded-md border border-brand bg-raised px-2 py-1 font-mono text-xs text-strong">{touch ? "Swipe right" : "Tab"}</kbd>
            </div>
          )}
          <Composer
            value={frame.draft}
            ghost={frame.ghost}
            onChange={noop}
            onSend={noop}
            onStop={busy ? noop : undefined}
            perch={<Cat look={DEMO_AGENT.look} mood={busy ? "working" : "gone"} className="mt-4 size-24" />}
            placeholder={busy ? "Steer" : `Message ${DEMO_AGENT.name}`}
          />
        </div>
      </div>
      {frame.canvasOpen && (
        <div className="absolute inset-0 z-30 lg:static lg:z-auto lg:min-w-104 lg:flex-1 lg:border-l lg:border-line">
          <CanvasPane canvases={canvases} activeId={canvases[0].id} onSelect={noop} edits={[]} onEdit={noop} onDiscard={noop} onClose={noop} readOnly={false} />
        </div>
      )}
    </>
  )
}

/** Stands in for the user's finger. It moves to the middle of what the script taps next. */
function Pointer({ tap, pressed }: { tap: Frame["tap"]; pressed: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  // Without dependencies, because the target moves while the thread scrolls.
  useLayoutEffect(() => {
    const box = tap && document.querySelector(tap.target)?.getBoundingClientRect()
    if (box) ref.current!.style.translate = `${box.x + box.width / 2}px ${box.y + box.height / 2}px`
  })
  return (
    <span
      ref={ref}
      aria-hidden
      data-demo-pointer
      className={`pointer-events-none fixed top-0 left-0 z-40 -mt-4 -ml-4 size-8 rounded-full border-2 border-brand bg-wash-strong transition-all duration-500 ease-snappy ${tap ? "" : "opacity-0"} ${pressed ? "scale-75" : ""}`}
    />
  )
}
