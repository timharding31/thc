# Find and fix defects across this effort

Review the entire effort's diff for bugs, edge cases, and unmet requirements before restructuring or cleanup.

## Before you start

Read `~/.claude/skills/to-issues/resources/correctness-review.md` in full and follow it. Also read `specs/genui-v2/context.md` and `specs/genui-v2/NOTES.md` if present.

Starting points for what is risky in this effort (not the whole review):
- **Schema / renderer drift:** Check that every component in `packages/gen-ui/src/catalog.ts` has a matching entry in `CATALOG_MENU`, `CATALOG_EXAMPLES`, `blockGuide`, `COMPONENTS` in `packages/gen-ui/src/react.tsx`, and `specToMarkdown` in `packages/gen-ui/src/export.ts`.
- **Backward compatibility:** Existing transcripts with old `render_ui` specs (`Stack`, `Section`, `MetricCard`, `KeyValueList`, `DataTable`, `ConfirmCard`, `ChoiceCard`, `AssumptionStrip`) must still fold and render identically.
- **`Tabs` validation & rendering:** Cycle detection, single-use element checks, missing child keys, and keyboard focus switching.
- **`DataTable` sorting + `rowInfo`:** Sorting rows must keep each row's `ⓘ` detail paired with its original row, never shifting to another row.
- **`Checklist` localStorage:** Keys must be scoped to `thc.checklist.<cardId>.<elementKey>`, survive malformed JSON or unavailable `localStorage` without throwing, and never emit `[[thc {...}]]` lines.
- **`ActionChips`:** Tapping a chip must prefill the composer without sending, and must be safe when `onPrefill` is omitted (e.g. on `DemoPage`).
- **Chart / export:** Recharts responsive sizing on narrow mobile viewports (390px), negative values in donut charts, CSV formula/quote escaping, and SVG/PNG export under THC's CSP.
- **MCP `block_guide` & `card-check`:** Unknown type handling in `block_guide`, and `card-check.ts` ensuring `BLOCK_GUIDE_TOOL` alone cannot satisfy a `RENDER_TOOL` expectation.

If nothing needs fixing, record that under `## Comments` and run `git commit --allow-empty -m "correctness-review: no defects found"`.

## Comments
