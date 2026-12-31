# Gen-UI v2 context

## Motivation

THC's current `packages/gen-ui` catalog is strong on interactive agent-in-the-loop controls (`ConfirmCard`, `ChoiceCard`, `AssumptionStrip`) and editable canvases, but has only 3 display primitives (`MetricCard`, `KeyValueList`, `DataTable`) and 2 layout containers (`Stack`, `Section`). Every component's example props are injected into every turn via `catalogPrompt()` in `apps/api/src/instructions.ts`, which keeps the catalog small.

This effort adopts the highest-leverage UI/UX and catalog-plumbing ideas from `sagarmainkar/hermes-genui` while preserving THC's core architecture (stock Hermes, transcript-as-source-of-truth for cards, Zod-validated MCP tools, `@thc/ui` design tokens, mobile-first layout).

## Key decisions (locked)

- **Chart library:** Use `recharts` in `packages/gen-ui` rather than hand-rolled SVG, styled with `@thc/ui` semantic CSS variables (`var(--brand)`, `var(--success)`, `var(--warning)`, `var(--purple)`, `var(--need)`, `var(--danger)`, `var(--fg-dim)`, `var(--line)`).
- **Checklist persistence:** Store tick state in `localStorage` keyed by `thc.checklist.${cardId}.${elementKey}`. Never emit `[[thc {...}]]` transcript lines for checklist ticks.
- **ActionChips behavior:** Tapping a chip prefills the composer via the existing `fillSuggestion` handler in `apps/web/src/pages/ThreadPage.tsx` (focusing the textarea and placing the cursor at the end); never auto-send.
- **Two-tier catalog:** Keep a compact one-line-per-block menu in `instructions.ts`, keep `ConfirmCard`, `ChoiceCard`, `AssumptionStrip`, and `FORM_EXAMPLE` inline so interactive prompts stay reliable, and serve full field schemas + valid examples on demand via a new `block_guide` MCP tool (`mcp__thc__block_guide`). Validation failures in `render_ui` continue returning valid examples automatically.
- **Progressive disclosure (`info`):** Reuse `@thc/ui`'s `<Sheet>` component. Tapping `ⓘ` on a `MetricCard`, `DataTable` row, `Chart` point, `OptionCard`, or `Timeline` item opens a `<Sheet>` with `{ title?, body?, items?: Pair[] }`.
- **Full-screen & export:** `apps/api/src/app.ts` already sets `imgSrc: ["'self'", "data:", "blob:"]` in CSP, so client-side SVG/PNG and CSV/Markdown exports work without CSP changes.
- **Recipes:** Ship Markdown layout recipes in `packages/gen-ui/recipes/*.md` with fenced `json` examples validated against `parseSpec` in Vitest.

## Codebase seams

- `packages/gen-ui/src/catalog.ts`: Zod schemas, `parseSpec`, `CATALOG_EXAMPLES`, `catalogPrompt`, `FORM_EXAMPLE`, `MAX_ELEMENTS` (currently 60).
- `packages/gen-ui/src/protocol.ts`: `RENDER_TOOL`, `CANVAS_TOOL`, `foldTranscript`, `resolveToolCall`, `cardActionSchema`.
- `packages/gen-ui/src/react.tsx`: `@json-render/react` registry, `COMPONENTS`, `<GenUi>` component and `CardContext`.
- `apps/api/src/mcp.ts`: MCP server (`render_ui`, `set_canvas`, `raise_idea`, `spec_runs`, `suggest_run`) and `cardExamples` error helper.
- `apps/api/src/instructions.ts`: per-run `buildInstructions` prompt sent to Hermes `/v1/runs`.
- `apps/api/scripts/card-check.ts` & `apps/api/src/card-check.test.ts`: live card-selection harness and its offline unit tests.
- `apps/web/src/components/Turns.tsx` & `apps/web/src/pages/ThreadPage.tsx`: `TurnContext`, `<GenUi>` wiring, `fillSuggestion`.
- `apps/web/src/lib/demoFixtures.ts` & `apps/web/src/pages/DemoPage.tsx`: component showcase and fixture tests (`demoFixtures.test.ts`, `smoke/demo.smoke.ts`).
- `packages/ui/src/`: `Badge`, `Button`, `Checkbox`, `PortalRoot`, `Pressable`, `Sheet`, `tokens.css`.
