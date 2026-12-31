# Add full-screen view and CSV, SVG/PNG, and Markdown export for cards

Lets users inspect dense tables and charts at full viewport width on a phone or desktop, and export tables as CSV, charts as SVG/PNG, and display cards as Markdown.

## Before you start

Read `specs/genui-v2/context.md`, `specs/genui-v2/issues/chart-block.md` (`## Comments`), `packages/gen-ui/src/react.tsx`, `packages/gen-ui/src/Chart.tsx`, `packages/ui/src/PortalRoot.tsx`, and `apps/api/src/app.ts` (note CSP `imgSrc: ["'self'", "data:", "blob:"]`).

## Shape of the solution

- Create `packages/gen-ui/src/export.ts` with pure, unit-testable functions:
  - `tableToCsv(columns, rows)`: RFC-4180 compliant CSV (escape quotes by doubling, quote fields containing commas, quotes, CR, or LF; format booleans as `Yes`/`No`, null/undefined as empty string).
  - `specToMarkdown(spec)`: walks `spec` from `spec.root` and renders a clean GitHub-flavored Markdown representation of all display blocks (`Section`, `Stack`, `Tabs`, `Callout`, `MetricCard`, `KeyValueList`, `DataTable`, `Chart` as a table, `OptionCard`, `Timeline`, `Checklist`). Interactive-only blocks (`ConfirmCard`, `ChoiceCard`, `AssumptionStrip`, `ActionChips`) can be omitted or summarized cleanly.
  - Client-side download/copy helpers (`downloadBlob(blob, filename)`, `exportSvgElement(svg, filename, format: "svg" | "png")`). For PNG export, serialize the Recharts `<svg>` with computed CSS variables inlined (or canvas-drawn using a `blob:` image URL, which CSP allows) and fall back cleanly if canvas export is unavailable.
- **Full-screen overlay**:
  - Add a compact icon toolbar in `DataTable` and `Chart` headers: Expand (full-screen) + Export (`CSV` for `DataTable`, `SVG` / `PNG` for `Chart`).
  - Render the full-screen overlay via `@thc/ui` `<PortalRoot>` with `role="dialog"`, `aria-modal="true"`, backdrop, Escape key handler, and Close button.
- **Copy Markdown**:
  - In `<GenUi>`, when a card contains display blocks (not purely an interactive prompt), show a subtle `Copy Markdown` icon/button that copies `specToMarkdown(state.spec)` via `navigator.clipboard.writeText` with brief "Copied" feedback.
- Write thorough unit tests in `packages/gen-ui/src/export.test.ts`.

## Comments
