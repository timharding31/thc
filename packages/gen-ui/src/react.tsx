import { defineCatalog, type Spec } from "@json-render/core"
import { defineRegistry, JSONUIProvider, Renderer, type BaseComponentProps } from "@json-render/react"
import { schema } from "@json-render/react/schema"
import { Badge, Button, Input, Pressable, Sheet } from "@thc/ui"
import { ArrowDownRight, ArrowRight, ArrowUpRight, Check } from "lucide-react"
import { createContext, useContext, useState, type ReactNode } from "react"
import { z } from "./zod"
import { componentProps, type ComponentName, type PropsOf } from "./catalog"
import type { CardAction, CardState } from "./protocol"

type ActionInput = CardAction extends infer A ? (A extends CardAction ? Omit<A, "card"> : never) : never

/** A choice the user has made but not sent. */
export type ChoicePick = Extract<CardAction, { action: "choose" }>

interface CardContext {
  state: CardState
  /** True while a run is active. Decisions wait for the turn to end; assumptions do not. */
  busy: boolean
  /** Assumption edits sent but not yet read by the agent, as "element/item". */
  pending: ReadonlySet<string>
  /** Options picked but not sent. */
  picks: ChoicePick[]
  /** Several questions in one drawing share one send button. */
  form: boolean
  pick: (element: string, options: string[]) => void
  act: (action: ActionInput, summary: string) => void
}

const Context = createContext<CardContext | null>(null)
function useCard() {
  const value = useContext(Context)
  if (!value) throw new Error("Cards render inside <GenUi>")
  return value
}

type ElementProps<K extends ComponentName> = PropsOf<K> & { elementKey: string; children?: ReactNode }

const CARD = "w-full rounded-lg border border-line bg-card shadow-card"
/** Everything takes a full row except metrics, which share one. */
const FLOW = "flex w-full flex-wrap gap-2.5"
const HEADING = "text-compact font-semibold text-dim"

function MetricCard({ label, value, delta, trend }: ElementProps<"MetricCard">) {
  const Icon = trend === "up" ? ArrowUpRight : trend === "down" ? ArrowDownRight : ArrowRight
  return (
    <div data-card className={`${CARD} min-w-32 flex-1 px-3.5 py-3`}>
      <div className={HEADING}>{label}</div>
      <div className="mt-0.5 text-xl font-bold text-strong tabular-nums">{value}</div>
      {delta && (
        <div className="mt-0.5 flex items-center gap-1 text-xs text-dim">
          {trend && <Icon className="size-3.5" />}
          {delta}
        </div>
      )}
    </div>
  )
}

function Pairs({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="divide-y divide-line">
      {items.map((item, i) => (
        <div key={i} className="flex justify-between gap-4 py-2 text-sm">
          <dt className="shrink-0 text-dim">{item.label}</dt>
          <dd className="min-w-0 text-right font-medium break-words text-strong">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function DataTable({ columns, rows }: ElementProps<"DataTable">) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null)
  const sorted = sort
    ? rows.toSorted((a, b) => {
        const [x, y] = [a[sort.key] ?? "", b[sort.key] ?? ""]
        const order = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })
        return order * sort.dir
      })
    : rows
  return (
    <div data-card className={`${CARD} overflow-x-auto`}>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line">
            {columns.map(c => {
              const dir = sort?.key === c.key ? sort.dir : 0
              return (
                <th key={c.key} aria-sort={dir === 1 ? "ascending" : dir === -1 ? "descending" : "none"} className="p-0">
                  <Pressable
                    onClick={() => setSort(dir === 1 ? { key: c.key, dir: -1 } : dir === -1 ? null : { key: c.key, dir: 1 })}
                    className={`w-full px-3.5 py-2.5 whitespace-nowrap ${HEADING} ${c.align === "right" ? "text-right" : ""}`}
                  >
                    {c.label}
                    {dir !== 0 && <span aria-hidden className="ml-1">{dir === 1 ? "↑" : "↓"}</span>}
                  </Pressable>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {sorted.map((row, i) => (
            <tr key={i}>
              {columns.map((c, j) => (
                <td key={c.key} className={`px-3.5 py-2 ${j === 0 ? "font-medium text-strong" : ""} ${c.align === "right" ? "text-right tabular-nums" : ""}`}>
                  {row[c.key] === true ? "Yes" : row[c.key] === false ? "No" : (row[c.key] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ConfirmCard({ elementKey, title, consequence, details, confirmLabel = "Approve", dismissLabel = "Dismiss" }: ElementProps<"ConfirmCard">) {
  const { state, busy, act } = useCard()
  const decision = state.decisions[elementKey]?.action
  return (
    <div data-card className={`${CARD} p-4`}>
      <div className="flex items-start justify-between gap-3">
        <div className="font-semibold text-strong">{title}</div>
        {decision === "approve" && <Badge tone="success">Approved</Badge>}
        {decision === "dismiss" && <Badge>Dismissed</Badge>}
      </div>
      <p className="mt-1 text-sm text-dim">{consequence}</p>
      {details?.length ? <div className="mt-2 border-t border-line"><Pairs items={details} /></div> : null}
      {!decision && (
        <div className="mt-3 flex gap-2">
          <Button variant="primary" className="flex-1 sm:flex-none" disabled={busy} onClick={() => act({ element: elementKey, action: "approve" }, `Approved: ${title}`)}>
            {confirmLabel}
          </Button>
          <Button className="flex-1 sm:flex-none" disabled={busy} onClick={() => act({ element: elementKey, action: "dismiss" }, `Dismissed: ${title}`)}>
            {dismissLabel}
          </Button>
        </div>
      )}
    </div>
  )
}

const chosenIn = (state: CardState, element: string) => {
  const decision = state.decisions[element]
  return decision?.action === "choose" ? decision.options : null
}

const answerText = ({ question, options }: { question: string; options: { id: string; label: string }[] }, ids: string[]) =>
  `${question} ${options.filter(o => ids.includes(o.id)).map(o => o.label).join(", ")}`

function ChoiceCard({ elementKey, question, options, multiple }: ElementProps<"ChoiceCard">) {
  const { state, busy, picks, form, pick, act } = useCard()
  const chosen = chosenIn(state, elementKey)
  const picked = picks.find(p => p.element === elementKey)?.options ?? []
  const submit = (ids: string[]) => act({ element: elementKey, action: "choose", options: ids }, answerText({ question, options }, ids))
  const tap = (option: string) => {
    if (multiple) pick(elementKey, picked.includes(option) ? picked.filter(x => x !== option) : [...picked, option])
    else if (form) pick(elementKey, [option])
    else submit([option])
  }
  const active = chosen ?? picked
  return (
    <div data-card className={`${CARD} p-4`}>
      <div className="font-semibold text-strong">{question}</div>
      <div className="mt-3 grid gap-2" role={multiple ? "group" : "radiogroup"} aria-label={question}>
        {options.map(o => {
          const on = active.includes(o.id)
          return (
            <Pressable
              key={o.id}
              role={multiple ? "checkbox" : "radio"}
              aria-checked={on}
              disabled={chosen !== null || (busy && !form)}
              onClick={() => tap(o.id)}
              className={`flex items-center gap-3 rounded-md border px-3.5 py-2.5 ${on ? "border-brand bg-wash" : "border-line-strong hover:bg-wash"} ${chosen && !on ? "opacity-50" : ""}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-strong">{o.label}</span>
                {o.description && <span className="block text-compact text-dim">{o.description}</span>}
              </span>
              {on && <Check className="size-4 shrink-0 text-brand-text" />}
            </Pressable>
          )
        })}
      </div>
      {multiple && !form && !chosen && (
        <Button variant="primary" className="mt-3" disabled={busy || !picked.length} onClick={() => submit(picked)}>
          Send {picked.length || ""}
        </Button>
      )}
    </div>
  )
}

function AssumptionStrip({ elementKey, items }: ElementProps<"AssumptionStrip">) {
  const { state, pending, act } = useCard()
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState("")
  const edits = state.assumptions[elementKey] ?? {}
  const item = items.find(i => i.id === editing)
  const save = () => {
    const value = draft.trim()
    if (item && value && value !== (edits[item.id] ?? item.value)) {
      act({ element: elementKey, action: "assume", item: item.id, value }, `${item.label}: ${value}`)
    }
    setEditing(null)
  }
  return (
    <div data-card className="w-full">
      <div className={`mb-1.5 ${HEADING}`}>Assuming</div>
      <div className="flex flex-wrap gap-1.5">
        {items.map(i => {
          const waiting = pending.has(`${elementKey}/${i.id}`)
          const changed = edits[i.id] !== undefined
          return (
            <Pressable
              key={i.id}
              onClick={() => {
                setDraft(edits[i.id] ?? i.value)
                setEditing(i.id)
              }}
              className={`rounded-full border px-3 py-1.5 text-compact pointer-coarse:py-2 ${waiting ? "border-transparent bg-warning-bg text-warning" : changed ? "border-brand bg-wash text-strong" : "border-line-strong bg-card text-strong"}`}
            >
              <span className={waiting ? "" : "text-dim"}>{i.label}: </span>
              <span className="font-medium">{edits[i.id] ?? i.value}</span>
              {waiting && <span> · sending</span>}
            </Pressable>
          )
        })}
      </div>
      <Sheet open={Boolean(item)} onOpenChange={open => !open && setEditing(null)} title={item?.label ?? ""}>
        <form
          className="flex gap-2 pt-1"
          onSubmit={e => {
            e.preventDefault()
            save()
          }}
        >
          <Input autoFocus aria-label={item?.label} value={draft} maxLength={200} onChange={e => setDraft(e.target.value)} />
          <Button type="submit" variant="primary">Change</Button>
        </form>
      </Sheet>
    </div>
  )
}

const COMPONENTS: { [K in ComponentName]: (props: ElementProps<K>) => ReactNode } = {
  Stack: ({ direction, children }) => <div className={direction === "horizontal" ? "flex w-full flex-wrap gap-2.5" : FLOW}>{children}</div>,
  Section: ({ title, children }) => (
    <section className="w-full">
      <h3 className="mb-2 font-semibold text-strong">{title}</h3>
      <div className={FLOW}>{children}</div>
    </section>
  ),
  MetricCard,
  KeyValueList: ({ items }) => <div data-card className={`${CARD} px-4 py-1`}><Pairs items={items} /></div>,
  DataTable,
  ConfirmCard,
  ChoiceCard,
  AssumptionStrip,
}

const catalog = defineCatalog(schema, {
  components: Object.fromEntries(
    Object.entries(componentProps).map(([name, props]) => [
      name,
      { props: (props as z.ZodObject).extend({ elementKey: componentProps.Section.shape.title }), slots: ["default"], description: name },
    ]),
  ),
  actions: {},
})

const { registry } = defineRegistry(catalog, {
  components: Object.fromEntries(
    Object.entries(COMPONENTS).map(([name, Component]) => {
      const Any = Component as (props: Record<string, unknown>) => ReactNode
      return [name, ({ props, children }: BaseComponentProps<Record<string, unknown>>) => <Any {...props}>{children}</Any>]
    }),
  ),
})

/** json-render does not tell a component its own key, and decisions are stored by key. */
function withKeys(spec: Spec): Spec {
  return {
    ...spec,
    elements: Object.fromEntries(Object.entries(spec.elements).map(([key, el]) => [key, { ...el, props: { ...el.props, elementKey: key } }])),
  }
}

const NONE: ReadonlySet<string> = new Set()

export function GenUi({
  cardId,
  state,
  busy,
  pending = NONE,
  picks,
  onPicks,
  onAction,
}: {
  cardId: string
  state: CardState
  busy: boolean
  pending?: ReadonlySet<string>
  picks: ChoicePick[]
  onPicks: (picks: ChoicePick[]) => void
  onAction: (actions: CardAction[], summary: string) => void
}) {
  const questions = Object.entries(state.spec.elements).filter(([, el]) => el.type === "ChoiceCard")
  const form = questions.length > 1
  const open = questions.filter(([key]) => !chosenIn(state, key))
  const mine = picks.filter(p => p.card === cardId)
  const ready = open.flatMap(([key, el]) => {
    const pick = mine.find(p => p.element === key)
    return pick ? [{ pick, text: answerText(el.props as PropsOf<"ChoiceCard">, pick.options) }] : []
  })
  const pick = (element: string, options: string[]) =>
    onPicks([
      ...picks.filter(p => p.card !== cardId || p.element !== element),
      ...(options.length ? [{ card: cardId, element, action: "choose" as const, options }] : []),
    ])
  return (
    <Context.Provider value={{ state, busy, pending, picks: mine, form, pick, act: (action, summary) => onAction([{ ...action, card: cardId } as CardAction], summary) }}>
      <JSONUIProvider registry={registry}>
        <Renderer spec={withKeys(state.spec)} registry={registry} />
      </JSONUIProvider>
      {form && open.length > 0 && (
        <Button
          variant="primary"
          className="mt-3 w-full sm:w-fit"
          disabled={busy || !ready.length}
          onClick={() => onAction(ready.map(r => r.pick), ready.map(r => r.text).join("\n"))}
        >
          {ready.length > 0 && ready.length < open.length ? `Send ${ready.length} of ${open.length}` : "Send answers"}
        </Button>
      )}
    </Context.Provider>
  )
}
