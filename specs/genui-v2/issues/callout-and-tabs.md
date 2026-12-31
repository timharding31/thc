# Add Callout banner and Tabs layout container blocks

Gives the agent two high-leverage structural blocks: a clear takeaway banner (`Callout`) to put a verdict at the top of a data card, and a `Tabs` container so multi-section answers stay compact on a phone screen.

## Before you start

Read `specs/genui-v2/context.md`, `specs/genui-v2/issues/block-guide-plumbing.md` (`## Comments`), `packages/gen-ui/src/catalog.ts`, `packages/gen-ui/src/react.tsx`, and `apps/web/src/lib/demoFixtures.ts`.

## Shape of the solution

- **Callout** (leaf component):
  - Props: `z.strictObject({ title: label.optional(), body: z.string().min(1).max(600), tone: z.enum(["neutral", "good", "warn", "bad"]).optional() })`.
  - Render as a full-width subtle tinted banner using `@thc/ui` tone tokens (`neutral` → `bg-subtle border-line`, `good` → `bg-success-bg text-success`, `warn` → `bg-warning-bg text-warning`, `bad` → `bg-danger-bg text-danger`) with crisp readable body text (`text-strong` / `text-fg`).
- **Tabs** (layout component):
  - Props: `z.strictObject({ tabs: z.array(z.strictObject({ id, label, child: id })).min(2).max(8) })`.
  - In `parseSpec`: `Tabs` belongs in `layoutProps`. Every `tab.child` must exist in `elements` AND appear in `el.children` (or derive reachability from `tabs.map(t => t.child)` and require `children` to match those keys so `@json-render/react` and cycle/single-use checks stay consistent). Reject duplicate tab ids or missing child keys.
  - Render with `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls`, and `role="tabpanel"`. Support Left/Right arrow keyboard navigation between tabs. Only render the active tab's child panel. Keep the tab strip horizontally scrollable on narrow mobile screens (`overflow-x-auto`).
- Add `Callout` and `Tabs` entries to `CATALOG_EXAMPLES` and `CATALOG_MENU`, add a showcase card to `DEMO_DISPLAY_SPEC` in `apps/web/src/lib/demoFixtures.ts`, and add `parseSpec` unit tests (valid + invalid tab child/duplicate id cases).

## Comments
