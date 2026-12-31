# Add two-tier catalog menu and on-demand block_guide MCP tool

Unlocks expanding THC's card catalog without bloating the per-turn system prompt. Instead of dumping every component's full example into `instructions.ts`, the prompt carries a compact one-line-per-block menu plus inline examples for the interactive controls, and Hermes fetches full schemas on demand via `mcp__thc__block_guide`.

## Before you start

Read `specs/genui-v2/context.md`, `packages/gen-ui/src/catalog.ts`, `packages/gen-ui/src/protocol.ts`, `apps/api/src/mcp.ts`, and `apps/api/src/instructions.ts`. Also read `apps/api/src/instructions.test.ts` and `apps/api/src/app.test.ts` around MCP tool tests.

## Shape of the solution

- In `packages/gen-ui/src/catalog.ts`:
  - Add `CATALOG_MENU: Record<ComponentName, string>` with a concise one-line description of what each component is for and when to use it.
  - Export `catalogMenuPrompt()` that formats `CATALOG_MENU` as compact bullet lines (keeping total output well under 2,500 chars).
  - Export `blockGuide(types: string[])`: for each known `ComponentName`, return its description, whether it takes children, its JSON schema summary (or field list derived from `componentProps[type]`), and `CATALOG_EXAMPLES[type]`. Return unknown names separately so callers can report them clearly. Keep existing `catalogPrompt()` exported if any caller/test still uses it, or update callers cleanly.
- In `packages/gen-ui/src/protocol.ts`, export `BLOCK_GUIDE_TOOL = "mcp__thc__block_guide"`.
- In `apps/api/src/mcp.ts`, register `block_guide` taking `{ types: z.array(z.string().min(1).max(64)).min(1).max(12) }`. Format the returned guide as compact text; if no requested type is known, return `{ isError: true, content: [...] }` listing valid component names.
- In `apps/api/src/instructions.ts`:
  - Update the `# This chat surface` section to mention `BLOCK_GUIDE_TOOL` alongside `RENDER_TOOL` and `CANVAS_TOOL`.
  - Show `catalogMenuPrompt()`, keep inline examples for `ConfirmCard`, `ChoiceCard`, `AssumptionStrip`, and `FORM_EXAMPLE`, and tell the model to call `mcp__thc__block_guide` before drawing display blocks whose fields it does not have yet.
  - Check `apps/api/src/app.test.ts` line ~276 so existing instruction assertions still pass.

## Comments
