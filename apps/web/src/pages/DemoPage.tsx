import { describeEdit, queueEdit, type CanvasEdit } from "@thc/gen-ui/canvas"
import { encodeMessage, type CardAction } from "@thc/gen-ui/protocol"
import { GenUi, type ChoicePick } from "@thc/gen-ui/react"
import {
  Badge,
  Button,
  Checkbox,
  Input,
  Menu,
  MenuItem,
  Pressable,
  Select,
  Sheet,
  Textarea,
  THEMES,
  type ThemeId,
  type Tone,
} from "@thc/ui"
import { ArrowLeft, Check, ChevronDown, Play, RotateCcw, StepForward } from "lucide-react"
import { useEffect, useState } from "react"
import { Link } from "react-router"
import { Page, SectionTitle } from "../components/Bits"
import { CanvasPane } from "../components/CanvasPane"
import { Markdown } from "../components/Markdown"
import { RunInspector } from "../components/RunInspector"
import {
  applyDemoAction,
  DEMO_CANVASES,
  DEMO_DISPLAY_SPEC,
  DEMO_INTERACTIVE_SPEC,
  DEMO_SSE_EVENTS,
  initialCardState,
} from "../lib/demoFixtures"
import { reduceLive, startLive } from "../lib/transcript"

const TONES: Tone[] = ["brand", "need", "success", "warning", "danger", "purple", "neutral"]

const SWATCHES = [
  { label: "bg", cls: "bg-bg border-line" },
  { label: "subtle", cls: "bg-subtle border-line" },
  { label: "card", cls: "bg-card border-line" },
  { label: "raised", cls: "bg-raised border-line" },
  { label: "wash", cls: "bg-wash border-line" },
  { label: "brand", cls: "bg-brand border-transparent" },
  { label: "need", cls: "bg-need border-transparent" },
  { label: "success", cls: "bg-success border-transparent" },
  { label: "warning", cls: "bg-warning border-transparent" },
  { label: "danger", cls: "bg-danger border-transparent" },
]

export function DemoPage({ theme, onTheme }: { theme: ThemeId; onTheme: (theme: ThemeId) => void }) {
  return (
    <Page
      title="Dev demo"
      actions={
        <Link
          to="/settings"
          className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-compact font-semibold text-dim hover:bg-wash hover:text-strong"
        >
          <ArrowLeft className="size-3.5" />
          Settings
        </Link>
      }
    >
      <div className="grid gap-8 pb-6">
        <ThemeSection theme={theme} onTheme={onTheme} />
        <PrimitivesSection />
        <GenUiSection />
        <CanvasSection />
        <SsePlaybackSection />
      </div>
    </Page>
  )
}

function ThemeSection({ theme, onTheme }: { theme: ThemeId; onTheme: (theme: ThemeId) => void }) {
  return (
    <section>
      <SectionTitle>Themes and tokens</SectionTitle>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Theme">
        {THEMES.map(t => (
          <Pressable
            key={t.id}
            role="radio"
            aria-checked={t.id === theme}
            data-theme={t.id}
            onClick={() => onTheme(t.id)}
            className={`flex items-center gap-3 rounded-lg border bg-bg px-3.5 py-2.5 ${t.id === theme ? "border-brand" : "border-line"}`}
          >
            <span className="flex">
              <span className="size-4 rounded-full bg-brand" />
              <span className="-ml-1 size-4 rounded-full border border-line-strong bg-card" />
            </span>
            <span className="flex-1 text-sm font-semibold text-strong">{t.label}</span>
            {t.id === theme && <Check className="size-4 text-brand-text" />}
          </Pressable>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-5 gap-2">
        {SWATCHES.map(s => (
          <div key={s.label} className="grid gap-1">
            <div className={`h-7 rounded-md border ${s.cls}`} />
            <span className="font-mono text-2xs text-dim">{s.label}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

function PrimitivesSection() {
  const [sheetOpen, setSheetOpen] = useState(false)
  const [checked, setChecked] = useState(true)
  const [menuPick, setMenuPick] = useState("Tokyo Night")
  const [selectValue, setSelectValue] = useState("hermes")
  const [inputValue, setInputValue] = useState("")
  const [textValue, setTextValue] = useState("Tonal hairline elevation with zero hard shadows.")

  return (
    <section>
      <SectionTitle>UI primitives</SectionTitle>
      <div className="grid gap-4 rounded-lg border border-line bg-card p-4 shadow-card">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary">Primary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="outline" size="sm" shape="pill">Pill</Button>
          <Button variant="primary" disabled>Disabled</Button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {TONES.map(tone => (
            <Badge key={tone} tone={tone}>{tone}</Badge>
          ))}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <Input
            aria-label="Sample input"
            placeholder="Text input"
            value={inputValue}
            onChange={e => setInputValue(e.target.value)}
          />
          <Select aria-label="Sample select" value={selectValue} onChange={e => setSelectValue(e.target.value)}>
            <option value="hermes">Hermes</option>
            <option value="meals">Meals</option>
            <option value="code">Code</option>
          </Select>
        </div>

        <Textarea
          aria-label="Sample textarea"
          rows={2}
          value={textValue}
          onChange={e => setTextValue(e.target.value)}
        />

        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="demo-portal-check" className="inline-flex items-center gap-2 text-sm text-strong">
            <Checkbox id="demo-portal-check" checked={checked} onChange={e => setChecked(e.target.checked)} />
            Portal scoped
          </label>

          <Menu
            trigger={
              <Button variant="outline" size="sm">
                Menu: {menuPick}
                <ChevronDown className="size-3.5" />
              </Button>
            }
          >
            {THEMES.map(t => (
              <MenuItem key={t.id} icon={null} onClick={() => setMenuPick(t.label)}>
                {t.label}
              </MenuItem>
            ))}
          </Menu>

          <Button variant="outline" size="sm" onClick={() => setSheetOpen(true)}>
            Open sheet
          </Button>
        </div>
      </div>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen} title="Base UI portal check">
        <div className="grid gap-3 pt-1">
          <p className="text-sm text-dim">
            Portals mount inside ThemeRoot so dialogs and menus inherit the active theme tokens.
          </p>
          <div className="flex justify-end">
            <Button variant="primary" onClick={() => setSheetOpen(false)}>Done</Button>
          </div>
        </div>
      </Sheet>
    </section>
  )
}

function GenUiSection() {
  const [displayState] = useState(() => initialCardState(DEMO_DISPLAY_SPEC))
  const [interactiveState, setInteractiveState] = useState(() => initialCardState(DEMO_INTERACTIVE_SPEC))
  const [picks, setPicks] = useState<ChoicePick[]>([])
  const [log, setLog] = useState<string[]>([])

  const onAction = (actions: CardAction[], summary: string) => {
    setInteractiveState(prev => applyDemoAction(prev, actions))
    setPicks([])
    setLog(prev => [encodeMessage(actions, summary), ...prev].slice(0, 5))
  }

  const reset = () => {
    setInteractiveState(initialCardState(DEMO_INTERACTIVE_SPEC))
    setPicks([])
    setLog([])
  }

  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <SectionTitle>Gen-UI catalog</SectionTitle>
        <Button size="sm" variant="ghost" onClick={reset}>
          <RotateCcw className="size-3.5" />
          Reset
        </Button>
      </div>
      <div className="grid gap-4">
        <GenUi
          cardId="demo-display"
          state={displayState}
          busy={false}
          picks={[]}
          onPicks={() => {}}
          onAction={() => {}}
        />
        <GenUi
          cardId="demo-interactive"
          state={interactiveState}
          busy={false}
          picks={picks}
          onPicks={setPicks}
          onAction={onAction}
        />
        {log.length > 0 && (
          <pre className="overflow-x-auto rounded-lg border border-line bg-bg px-3.5 py-2.5 font-mono text-xs text-dim">
            {log.join("\n---\n")}
          </pre>
        )}
      </div>
    </section>
  )
}

function CanvasSection() {
  const [activeId, setActiveId] = useState(DEMO_CANVASES[0].id)
  const [edits, setEdits] = useState<CanvasEdit[]>([])
  const [open, setOpen] = useState(true)

  const active = DEMO_CANVASES.find(c => c.id === activeId) ?? DEMO_CANVASES[0]
  const activeEdits = edits.filter(e => e.canvas === active.id)

  return (
    <section className="min-w-0">
      <SectionTitle>Working canvas</SectionTitle>
      {open ? (
        <div className="overflow-hidden rounded-lg border border-line shadow-card">
          <CanvasPane
            canvases={DEMO_CANVASES}
            activeId={activeId}
            onSelect={setActiveId}
            edits={edits}
            onEdit={edit => setEdits(prev => queueEdit(prev, edit))}
            onDiscard={() => setEdits(prev => prev.filter(e => e.canvas !== active.id))}
            onClose={() => setOpen(false)}
            readOnly={false}
          />
        </div>
      ) : (
        <Button variant="outline" onClick={() => setOpen(true)}>Reopen canvas</Button>
      )}
      {activeEdits.length > 0 && (
        <pre className="mt-3 overflow-x-auto rounded-lg border border-line bg-bg px-3.5 py-2.5 font-mono text-xs text-dim">
          {encodeMessage(activeEdits, activeEdits.map(e => describeEdit(e, active)).join("\n"))}
        </pre>
      )}
    </section>
  )
}

function SsePlaybackSection() {
  const [cursor, setCursor] = useState(DEMO_SSE_EVENTS.length)
  const [playing, setPlaying] = useState(false)
  const active = playing && cursor < DEMO_SSE_EVENTS.length

  useEffect(() => {
    if (!active) return
    const timer = window.setTimeout(() => {
      setCursor(c => {
        const next = Math.min(DEMO_SSE_EVENTS.length, c + 1)
        if (next >= DEMO_SSE_EVENTS.length) setPlaying(false)
        return next
      })
    }, 350)
    return () => window.clearTimeout(timer)
  }, [active, cursor])

  const live = DEMO_SSE_EVENTS.slice(0, cursor).reduce(reduceLive, startLive("demo-run"))
  const text = live.turn.parts.filter(p => p.kind === "text").map(p => p.text).join("\n\n")

  const replay = () => {
    setCursor(0)
    setPlaying(true)
  }

  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <SectionTitle>SSE playback</SectionTitle>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={replay}>
            <Play className="size-3.5" />
            Replay
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={cursor >= DEMO_SSE_EVENTS.length}
            onClick={() => {
              setPlaying(false)
              setCursor(c => Math.min(DEMO_SSE_EVENTS.length, c + 1))
            }}
          >
            <StepForward className="size-3.5" />
            Step
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={cursor === 0}
            onClick={() => {
              setPlaying(false)
              setCursor(0)
            }}
          >
            <RotateCcw className="size-3.5" />
            Clear
          </Button>
        </div>
      </div>
      <div className="grid gap-3 rounded-lg border border-line bg-card p-4 shadow-card">
        <div className="flex items-center justify-between gap-2 text-xs text-dim tabular-nums">
          <span>{cursor} of {DEMO_SSE_EVENTS.length} events</span>
          <Badge tone={live.ended ? "success" : cursor > 0 ? "brand" : "neutral"}>
            {live.ended ? live.ended.status : cursor > 0 ? "streaming" : "idle"}
          </Badge>
        </div>
        <RunInspector steps={live.turn.steps} running={!live.ended && cursor > 0} />
        {text && <Markdown text={text} />}
      </div>
    </section>
  )
}
