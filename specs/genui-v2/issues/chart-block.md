# Add Recharts-backed Chart block (line, bar, donut) with point drilldown

Closes the largest visual gap in THC's card catalog by adding `line`, `bar`, and `donut` charts built on Recharts, styled with `@thc/ui` CSS variables, and wired into the `info` `<Sheet>` drilldown on tap.

## Before you start

Read `specs/genui-v2/context.md`, the `## Comments` of `block-guide-plumbing` and `info-sheet-and-action-chips`, `packages/gen-ui/package.json`, `packages/gen-ui/src/catalog.ts`, `packages/gen-ui/src/react.tsx`, and `packages/ui/src/tokens.css`.

## Shape of the solution

- Add `recharts` to `packages/gen-ui/package.json` dependencies (run `pnpm install` so `pnpm-lock.yaml` updates cleanly and `pnpm check` passes).
- **Chart schema** in `packages/gen-ui/src/catalog.ts`:
  - `kind: z.enum(["line", "bar", "donut"])`
  - `title: label.optional()`
  - `categories: z.array(z.string().min(1).max(60)).min(1).max(50)`
  - `series: z.array(z.strictObject({ name: label, data: z.array(z.number().finite()).min(1).max(50) })).min(1).max(6)`
  - `unit: z.string().min(1).max(20).optional()`
  - `pointInfo: z.record(z.string().min(1).max(60), infoDetailSchema).optional()` (keyed by category label)
  - In `parseSpec` (or via schema refinement), reject any series whose `data.length !== categories.length`, and for `kind === "donut"` reject `series.length !== 1` or negative values.
- **Rendering** (create `packages/gen-ui/src/Chart.tsx` to keep `react.tsx` focused):
  - Palette derived strictly from `@thc/ui` CSS variables: `["var(--brand)", "var(--success)", "var(--warning)", "var(--purple)", "var(--need)", "var(--danger)"]`.
  - Use Recharts `ResponsiveContainer`, `LineChart`, `BarChart`, `PieChart` (with `innerRadius` for donut), `Tooltip`, `XAxis`, `YAxis`, `CartesianGrid`, and `Legend` (when `series.length > 1` or `donut`). Style grid/axes/tooltip with `var(--line)`, `var(--fg-dim)`, `var(--popover)`, `var(--fg-strong)`.
  - Clicking a bar, line dot/point, or donut slice whose category label exists in `pointInfo` opens the `@thc/ui` `<Sheet>` with that point's details. Show a subtle hint when `pointInfo` is present so mobile users know points are tappable.
- Register `Chart` in `catalog.ts` (`CATALOG_EXAMPLES`, `CATALOG_MENU`) and `react.tsx`, add a chart card to `DEMO_DISPLAY_SPEC`, and add unit tests in `gen-ui.test.ts`.

## Comments
