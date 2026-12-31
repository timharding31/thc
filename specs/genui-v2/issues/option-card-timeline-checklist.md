# Add OptionCard, Timeline, and localStorage-backed Checklist blocks

Adds the remaining three display blocks so the agent can draw structured option comparisons, itineraries/progress timelines, and checkable task/packing lists without falling back to dense markdown.

## Before you start

Read `specs/genui-v2/context.md`, the `## Comments` of `block-guide-plumbing` and `info-sheet-and-action-chips`, `packages/gen-ui/src/catalog.ts`, `packages/gen-ui/src/react.tsx`, `packages/ui/src/Checkbox.tsx` (or `packages/ui/src/Field.tsx` for `Checkbox`), and `apps/web/src/lib/demoFixtures.ts`.

## Shape of the solution

- **`OptionCard`** (leaf):
  - Props: `z.strictObject({ title: label, value: z.string().min(1).max(60), subtitle: z.string().max(160).optional(), recommended: z.boolean().optional(), facts: z.array(pair).min(1).max(8), info: infoDetailSchema.optional() })`.
  - Render as a flexible card (`min-w-56 flex-1`) that sits side-by-side inside `Stack(direction="horizontal")` on wide screens and stacks cleanly on mobile. Highlight `recommended` with `border-brand` and `<Badge tone="brand">Recommended</Badge>`. Include the `<InfoButton>` when `info` is present.
- **`Timeline`** (leaf):
  - Props: `z.strictObject({ title: label.optional(), items: z.array(z.strictObject({ label: z.string().min(1).max(60), title: label, detail: z.string().max(300).optional(), status: z.enum(["done", "active", "upcoming"]).optional(), progress: z.number().min(0).max(100).optional(), info: infoDetailSchema.optional() })).min(1).max(30) })`.
  - Render a vertical timeline rail with status dots (`done` → `bg-success`, `active` → `bg-brand`, `upcoming` → `border-line-strong bg-card`), optional progress bar (`0..100%` using `bg-brand`), and optional `<InfoButton>`.
- **`Checklist`** (leaf):
  - Props: `z.strictObject({ title: label.optional(), items: z.array(z.strictObject({ id, label: z.string().min(1).max(200), checked: z.boolean().optional(), note: z.string().max(200).optional() })).min(1).max(40) })`.
  - Persist user tick overrides in `localStorage` under `thc.checklist.${cardId}.${elementKey}` (wrap `localStorage` access in `try/catch` so private browsing or SSR/test environments never throw). Merge saved overrides over the initial `item.checked` defaults. Never call `onAction` or emit `[[thc {...}]]`. Show a compact `done / total` counter in the header.
- Register all three in `CATALOG_EXAMPLES`, `CATALOG_MENU`, `react.tsx`, `DEMO_DISPLAY_SPEC`, and `gen-ui.test.ts`.

## Comments
