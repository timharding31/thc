import type { Spec } from "@json-render/core"
import { z } from "./zod"

/**
 * The runtime catalog: the only components a model may render.
 * React-free, so the API's MCP tool and the web renderer validate against the same schemas.
 */

const id = z.string().regex(/^[\w-]{1,64}$/, "use letters, digits, - and _ only")
const label = z.string().min(1).max(120)
const scalar = z.union([z.string().max(2000), z.number(), z.boolean(), z.null()])
const pair = z.strictObject({ label, value: z.string().max(500) })

const layoutProps = {
  Stack: z.strictObject({
    direction: z.enum(["vertical", "horizontal"]).optional(),
  }),
  Section: z.strictObject({ title: label }),
}

const leafProps = {
  MetricCard: z.strictObject({
    label,
    value: z.string().min(1).max(60),
    delta: z.string().max(60).optional(),
    trend: z.enum(["up", "down", "flat"]).optional(),
  }),
  KeyValueList: z.strictObject({ items: z.array(pair).min(1).max(30) }),
  DataTable: z.strictObject({
    columns: z
      .array(z.strictObject({ key: id, label, align: z.enum(["left", "right"]).optional() }))
      .min(1)
      .max(10),
    rows: z.array(z.record(z.string(), scalar)).max(200),
  }),
  ConfirmCard: z.strictObject({
    title: label,
    consequence: z.string().min(1).max(500),
    details: z.array(pair).max(12).optional(),
    confirmLabel: z.string().min(1).max(40).optional(),
    dismissLabel: z.string().min(1).max(40).optional(),
  }),
  ChoiceCard: z.strictObject({
    question: z.string().min(1).max(300),
    options: z
      .array(z.strictObject({ id, label, description: z.string().max(300).optional() }))
      .min(2)
      .max(12),
    multiple: z.boolean().optional(),
  }),
  AssumptionStrip: z.strictObject({
    items: z.array(z.strictObject({ id, label, value: z.string().min(1).max(200) })).min(1).max(6),
  }),
}

export const componentProps = { ...layoutProps, ...leafProps }
export type ComponentName = keyof typeof componentProps
export type PropsOf<K extends ComponentName> = z.infer<(typeof componentProps)[K]>
export const COMPONENT_NAMES = Object.keys(componentProps) as ComponentName[]

export const MAX_ELEMENTS = 60

const elementSchema = z.strictObject({
  type: z.enum(COMPONENT_NAMES as [ComponentName, ...ComponentName[]]),
  props: z.record(z.string(), z.unknown()).default({}),
  children: z.array(id).max(30).optional(),
})

/** Input schema for the render_ui tool. A strict subset of a json-render spec: no actions, state or bindings. */
export const renderUiInput = z.strictObject({
  root: id.describe("Key of the root element"),
  elements: z.record(z.string(), elementSchema).describe("Flat map of element key to {type, props, children?}"),
})

export type ParseResult<T> = { ok: true; value: T } | { ok: false; errors: string[] }

export function issues(prefix: string, error: z.ZodError): string[] {
  return error.issues.map(i => `${[prefix, ...i.path].filter(p => p !== "").join(".")}: ${i.message}`)
}

/** Validates everything json-render would otherwise fail on at render time. */
export function parseSpec(input: unknown): ParseResult<Spec> {
  const parsed = renderUiInput.safeParse(input)
  if (!parsed.success) return { ok: false, errors: issues("", parsed.error) }
  const { root, elements } = parsed.data
  const keys = Object.keys(elements)
  const errors: string[] = []
  if (keys.length > MAX_ELEMENTS) errors.push(`elements: at most ${MAX_ELEMENTS} allowed`)
  if (!Object.hasOwn(elements, root)) errors.push(`root: no element named "${root}"`)

  const clean: Spec["elements"] = {}
  for (const key of keys) {
    const el = elements[key]
    if (!id.safeParse(key).success) errors.push(`elements.${key}: invalid key`)
    const props = componentProps[el.type].safeParse(el.props)
    if (!props.success) errors.push(...issues(`elements.${key}.props`, props.error))
    if (el.children?.length && !(el.type in layoutProps)) {
      errors.push(`elements.${key}: ${el.type} cannot have children`)
    }
    for (const child of el.children ?? []) {
      if (!Object.hasOwn(elements, child)) errors.push(`elements.${key}.children: no element named "${child}"`)
    }
    if (props.success) clean[key] = { type: el.type, props: props.data as Record<string, unknown>, children: el.children ?? [] }
  }
  if (errors.length) return { ok: false, errors }

  // Every element may appear once, which also rules out cycles.
  const seen = new Set<string>()
  const queue = [root]
  while (queue.length) {
    const key = queue.pop()!
    if (seen.has(key)) return { ok: false, errors: [`elements.${key}: used more than once`] }
    seen.add(key)
    queue.push(...(clean[key].children ?? []))
  }
  return { ok: true, value: { root, elements: clean } }
}

/** Compact signatures for the prompt. A test checks that each example is valid. */
export const CATALOG_EXAMPLES: Record<ComponentName, Record<string, unknown>> = {
  Stack: { direction: "vertical" },
  Section: { title: "Costs" },
  MetricCard: { label: "Total", value: "$42", delta: "+$3", trend: "up" },
  KeyValueList: { items: [{ label: "Region", value: "us-east" }] },
  DataTable: { columns: [{ key: "name", label: "Name" }, { key: "cost", label: "Cost", align: "right" }], rows: [{ name: "A", cost: 3 }] },
  ConfirmCard: { title: "Send the list?", consequence: "Adds 14 items to the shared list.", confirmLabel: "Send" },
  ChoiceCard: { question: "Which one?", options: [{ id: "a", label: "First" }, { id: "b", label: "Second" }], multiple: false },
  AssumptionStrip: { items: [{ id: "budget", label: "Budget", value: "under $50" }] },
}

/** The complete render_ui call shown in the prompt. */
export const FORM_EXAMPLE = {
  root: "form",
  elements: {
    form: { type: "Stack", props: {}, children: ["day", "size"] },
    day: { type: "ChoiceCard", props: { question: "Which day?", options: [{ id: "sat", label: "Saturday" }, { id: "sun", label: "Sunday" }] } },
    size: { type: "ChoiceCard", props: { question: "How many people?", options: [{ id: "two", label: "Two" }, { id: "four", label: "Four" }] } },
  },
}

export function catalogPrompt(): string {
  return COMPONENT_NAMES.map(name => `- ${name} ${JSON.stringify(CATALOG_EXAMPLES[name])}`).join("\n")
}
