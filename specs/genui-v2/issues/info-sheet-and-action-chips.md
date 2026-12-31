# Add info detail drilldown sheet and composer-prefill ActionChips block

Keeps mobile cards scannable by tucking backing details behind an `ⓘ` trigger that opens `@thc/ui`'s `<Sheet>`, and adds tappable `ActionChips` under a card that prefill the thread composer so the user can take the obvious next step with one tap.

## Before you start

Read `specs/genui-v2/context.md`, `specs/genui-v2/issues/block-guide-plumbing.md` (`## Comments`), `packages/gen-ui/src/catalog.ts`, `packages/gen-ui/src/react.tsx` (note how `AssumptionStrip` already uses `<Sheet>`), `apps/web/src/components/Turns.tsx`, and `apps/web/src/pages/ThreadPage.tsx` (look at `fillSuggestion` and `TurnContext`).

## Shape of the solution

- **Shared `infoDetailSchema`** in `packages/gen-ui/src/catalog.ts`:
  - `export const infoDetailSchema = z.strictObject({ title: label.optional(), body: z.string().min(1).max(1000).optional(), items: z.array(pair).min(1).max(20).optional() }).refine(v => Boolean(v.body || v.items?.length), "info needs body or items")` (export `InfoDetail` type).
  - Add optional `info: infoDetailSchema.optional()` to `MetricCard`.
  - Add optional `rowInfo: z.record(z.string().regex(/^\d+$/), infoDetailSchema).optional()` to `DataTable` (keyed by 0-based row index string of the original `rows` array — keep the original index attached before sorting so sorting does not detach a row's info!).
  - Build a reusable `<InfoButton info={...} label={...} />` helper in `packages/gen-ui/src/react.tsx` that renders a small accessible `ⓘ` button (`lucide-react` `Info` icon) and opens `@thc/ui` `<Sheet>` showing `title`, `body`, and `<Pairs items={...} />`.
- **`ActionChips`** leaf block:
  - Props: `z.strictObject({ items: z.array(z.strictObject({ label: z.string().min(1).max(60), prompt: z.string().min(1).max(400) })).min(1).max(6) })`.
  - Add optional `onPrefill?: (text: string) => void` to `<GenUi>` props and `CardContext`.
  - Render as a wrapping row of pill `<Pressable>` buttons matching the suggested-reply pill aesthetic in `ThreadPage.tsx`. When tapped, call `onPrefill?.(item.prompt)` — never call `onAction` and never send immediately.
  - Wire `onPrefill: fillSuggestion` through `TurnContext` in `apps/web/src/pages/ThreadPage.tsx` and `apps/web/src/components/Turns.tsx`. Leave `onPrefill` optional so `DemoPage` and tests work with or without it.
- Update `CATALOG_EXAMPLES`, `CATALOG_MENU`, `DEMO_DISPLAY_SPEC`, and unit tests.

## Comments
