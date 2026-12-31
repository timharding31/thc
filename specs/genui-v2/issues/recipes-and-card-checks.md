# Add validated layout recipe files and extend card-check coverage

Ships reusable Markdown layout recipes so the agent composes rich multi-block cards reliably, validates every recipe JSON example in CI, and updates the `card-check` harness to understand `block_guide` and the new display blocks.

## Before you start

Read `specs/genui-v2/context.md`, the `## Comments` of `callout-and-tabs`, `chart-block`, and `option-card-timeline-checklist`, `packages/gen-ui/src/catalog.ts`, `apps/api/scripts/card-check.ts`, and `apps/api/src/card-check.test.ts`.

## Shape of the solution

- Create `packages/gen-ui/recipes/` with four concise Markdown recipes:
  - `comparison.md` (Callout verdict + horizontal `OptionCard`s + `DataTable` + `ActionChips`)
  - `status-digest.md` (Callout verdict + `MetricCard`s with `info` + `Tabs` with `Chart` and `DataTable`)
  - `trip-plan.md` (`MetricCard` budget summary + `Timeline` with `info` + `Checklist`)
  - `cost-breakdown.md` (Callout + `Chart` donut/bar with `pointInfo` + `DataTable`)
  - Each recipe stays short: when to use it, layout rules, and one complete fenced ````json` `render_ui` example.
- Create `packages/gen-ui/src/recipes.test.ts` that discovers every `*.md` file in `packages/gen-ui/recipes/`, extracts every fenced ````json` block, parses it, and asserts `parseSpec(json)` returns `{ ok: true }`. Fail if a recipe has zero JSON blocks.
- In `apps/api/scripts/card-check.ts`:
  - Add `BLOCK_GUIDE_TOOL` to `INTERFACE` so calling `mcp__thc__block_guide` before `mcp__thc__render_ui` is treated as an expected interface call rather than a risky tool call, while still evaluating the final `expect` check against `RENDER_TOOL` / `CANVAS_TOOL` / `CLARIFY` (verify how `runChecks` collects observed interface tools so `BLOCK_GUIDE_TOOL` alone does not satisfy a `RENDER_TOOL` expectation).
  - Add two new checks to `CHECKS`: a data-trend/chart summary prompt expecting `[RENDER_TOOL]` and a read-only option comparison prompt expecting `[RENDER_TOOL]`.
- In `apps/api/src/card-check.test.ts`, add offline unit tests proving `BLOCK_GUIDE_TOOL` followed by `RENDER_TOOL` passes, and `BLOCK_GUIDE_TOOL` alone fails when `RENDER_TOOL` is expected.

## Comments
