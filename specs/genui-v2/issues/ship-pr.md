# Push the branch and open the PR

Push `genui-v2` and open a pull request into `main` summarizing the full effort and what still needs manual verification.

## Before you start

Read `specs/genui-v2/NOTES.md` and every issue's `## Comments`, including any defect that a review left unproven or unfixed. Confirm you are not on `main` (report BLOCKED if the current branch is `main`).

## Steps

1. Update `README.md` if needed to reflect the expanded `render_ui` catalog and `block_guide` MCP tool, and commit if changed (if nothing in docs needs updating, proceed to push).
2. Push `genui-v2` to `origin` without force (`git push -u origin genui-v2`).
3. Open a PR into `main` via `gh pr create` (or update the existing PR for `genui-v2` via `gh pr edit`) whose body includes:
   - What changed by area (`packages/gen-ui`, `apps/api`, `apps/web`).
   - New dependencies (`recharts`), migrations (none), and new environment variables (none).
   - What was left out (`out_of_scope`).
   - A `## Check after merge` section listing what no automated run could verify:
     - Restart Hermes after deploy so it picks up the new `block_guide` MCP tool (per `README.md`).
     - Run `pnpm smoke` locally in Chrome (especially `demo.smoke.ts` at 390px and 1280px).
     - Run `node --import tsx scripts/card-check.ts` in `apps/api` against live Hermes.
     - Visually spot-check Recharts rendering and SVG/PNG export in both Tokyo Night and Porcelain + Navy themes on mobile.
4. Never merge or deploy.

## Comments
