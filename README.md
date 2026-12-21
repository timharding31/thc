# THC — Tim's Hermes Client

Mobile-first PWA client for Hermes built on `@base-ui/react`, Tailwind v4, `@hh/brand` light themes, and Tokyo Night dark mode (zero hard shadows).

## Packages
- `packages/ui` (`@thc/ui`): Theme tokens (`Tokyo Night`, `Porcelain + Navy`, `Linen + Bottle`, `Antique + Tequila`), `ThemeRoot` (Base UI portal container), `Button`, `Badge`, `Sheet`.
- `apps/api` (`@thc/api`): Thin Hono BFF proxying stock Hermes `/api/sessions` and `/v1/runs`, receiving HMAC-SHA256 `hooks.outbound` webhooks at `POST /api/webhooks/hermes`, and reading/editing `~/.hermes/memories/USER.md` and `MEMORY.md`.
- `apps/web` (`@thc/web`): React 19 + Vite + Tailwind v4 PWA with Thread + Pinned Working Canvas, top-level Decision Inbox tab, 3 Beaujolais specialist personas (Hermes, Meals, Code), quiet run inspector, native approval/clarify UI, and Memory editor.

## Local dev
```bash
pnpm install
pnpm dev:api   # http://127.0.0.1:4101
pnpm dev:web   # http://127.0.0.1:4100
```
