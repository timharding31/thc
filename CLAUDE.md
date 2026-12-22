# THC

- `pnpm check` runs in CI. `pnpm smoke` does not, because it needs an installed Chrome: run it yourself after a change to `apps/web`, `packages` or the API routes. Do not run two at once: on a Mac, a Chrome that quits clears the notifications of the others.
- In `apps/api`, a user can delete a thread while a call to Hermes is in progress. After an `await` on Hermes, check `threads.isRemoved(id)` before you write a row for that thread or push a notification about it.
