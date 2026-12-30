# THC: Tim's Hermes Client

A mobile-first web app for [Hermes Agent](https://github.com/NousResearch/hermes-agent). It talks to a stock Hermes, with no fork or patches.

- **Threads** stream live, survive reloads mid-run, and can be steered, stopped, forked, pinned and moved to another model.
- **Search** finds threads by title, and by what you and the agent wrote. At startup the server indexes the listed threads that search does not cover yet.
- **Cards** let the agent draw metrics, tables, choices, confirmations and editable assumptions in the thread.
- **Agents** each have instructions, a theme color and a cat to dress. Add and edit them from Home. The cat acts out what the agent is doing.
- **Suggestions** learn from what you type, in this app and over Signal: the first messages on Home, the replies in a thread, and the text ahead of your cursor. They need `THC_COMPLETE_URL`, and send samples of your past messages to that model.
- **Canvas** pins one editable table, document or Mermaid diagram beside the thread. Edits go back to the agent as diffs.
- **Inbox** collects approvals and questions from every session, plus long runs, scheduled jobs, ideas and feedback. Approvals and questions from this app can be answered in place.
- **Jobs** lists Hermes' scheduled jobs. They can be run, paused and edited; Hermes creates them from a chat.
- **Runs** starts and follows unattended coding runs of a spec, with their progress, failures, estimated cost and pull request. Hermes can read them and suggest one, but only you can start one.
- **Memory** edits Hermes' `USER.md` and `MEMORY.md`, and refuses to overwrite a change Hermes made meanwhile.
- **Push notifications** arrive when a run finishes or needs an answer. You can deny an approval from its notification, and allow it once if the notification shows the whole command. Both work only for approvals from this app.

## How it fits together

```
phone ── Tailscale Serve ── apps/api ── Hermes /v1/runs, /api/sessions
                              │  ▲
                 serves apps/web  └── Hermes: signed webhooks, MCP tools
```

| Path | What it is |
|---|---|
| `apps/web` | React app: Vite, Tailwind, Base UI |
| `apps/api` | Hono server: identity check, Hermes proxy, webhooks, push, MCP tools |
| `apps/runner` | Spec runner: a separate service on the host that runs `loop.sh` |
| `packages/gen-ui` | Card catalog, canvas model, and the protocol both sides share |
| `packages/ui` | Theme tokens and base components |

**The Hermes transcript is the only store for cards and canvases.** The agent's tool calls hold what it drew. The user's taps and edits are `[[thc {...}]]` lines at the top of their messages. Folding the transcript rebuilds the interface, so forks and reloads cannot drift. The app's own SQLite file holds the agents, which `personas.json` only seeds in a new database, and persona tags, run ids, inbox state and push subscriptions. It also holds three copies made from transcripts: the list of canvases, the user and assistant text that search reads, and what the user typed. Tool output is never copied. The copies can be rebuilt from Hermes, and deleting a thread deletes them.

## Security

- Tailscale Serve sets `Tailscale-User-Login`, and the API accepts only the logins in `THC_ALLOWED_LOGINS`. **Publish the port on loopback only**, because anyone who can reach it directly can forge that header.
- Hermes shares a Docker network with the app, so a loopback port does not keep it out. Set `THC_SOCKET` and point Tailscale Serve at that Unix socket: the port then answers only the health check, the webhooks and `/mcp`.
- Webhooks need a valid HMAC signature and are checked for age and replay. The MCP endpoint needs a bearer token.
- Agent output renders as markdown without raw HTML. The content security policy blocks remote images and scripts, so a prompt-injected reply cannot leak data through an image URL.
- Files are served only from `THC_MEDIA_ROOTS`.
- Attached files are saved to `THC_UPLOAD_DIR`, up to 25 MB each. Leave it unset to turn uploads off.

## Run it

```bash
cp .env.example .env   # fill it in
pnpm install
set -a; . ./.env; set +a
pnpm dev:api           # http://127.0.0.1:4101
pnpm dev:web           # http://127.0.0.1:4100
pnpm check             # lint, types, tests, build
pnpm smoke             # opens the built app in your installed Chrome; "pnpm smoke home" runs one scenario
```

For production, build the `Dockerfile`, publish `127.0.0.1:4101`, mount a volume at `/data`, then run:

```bash
tailscale serve --bg --https=443 http://127.0.0.1:4101
```

Installing the app and push notifications both need HTTPS.

### Deploy on merge

After `pnpm check` passes on `main`, the `deploy` job in `.github/workflows/check.yml` joins the tailnet and sends a `git archive` of the commit to the server over SSH. It needs:

- **On the server.** A deploy script that reads the archive on stdin, and a line in `authorized_keys` that limits the CI key to that script: `restrict,command="..." ssh-ed25519 ...`. The logs of this repo's Actions runs are public, so the script must not print container logs. Tailscale SSH takes over port 22, so expose the ordinary SSH server with `tailscale serve --bg --tcp=2222 tcp://127.0.0.1:22`.
- **In Tailscale.** The tag `tag:ci`, and an OpenID Connect credential for GitHub with that tag, the `Auth Keys: Write` scope, and a subject that matches only this repo's `lab` environment.
- **In GitHub.** An environment named `lab` that only `main` can use, with the variables `TS_OAUTH_CLIENT_ID` and `TS_AUDIENCE` and the secret `DEPLOY_SSH_KEY`.

The deploy does not restart Hermes. Restart it yourself after a change to the MCP tools.

On Android, the installed app appears in the share sheet. After the manifest changes, Android can take a day to load the new one. Reinstalling the app is faster.

## Spec runs

`apps/runner` builds specs on the host, one per repo at a time. A spec is ready when `specs/<name>/spec.json` has open issues on a pushed branch called `<name>`, or on `main` if no such branch has work of its own. The runner checks out the branch `<name>`, which it cuts from `main` if needed, runs `loop.sh`, and pushes the final state. The spec's last issue opens the pull request.

- **It has its own Linux user,** without sudo and with its own Docker daemon, because a run executes code that an agent wrote.
- **Only its Unix socket reaches it.** Mount the socket's directory into THC's container and set `THC_RUNNER_SOCKET`. Without it, the app hides Runs.
- **Whoever can change the app can start a run.** Protect `main`, and do not let Hermes deploy other commits.
- **A start names a commit,** and the runner refuses if the branch has moved since the page showed it.
- **A comment waits until `loop.sh` next calls Claude.** `loop.sh` fails an issue whose file has uncommitted changes.
- **The cap is on the Claude CLI's cost estimate.** `loop.sh` checks it between issues, so a run can go past it by one issue.

**Order.** List the specs that must merge first in `spec.json`, by name: `"after": ["plan-openings"]`. Runs shows the spec under Blocked, and the runner refuses to start it or write its issues, until each of those is merged. A spec is merged when main has it under `specs/archive`, or when main's copy has finished issues and nothing open but wrap-up steps such as `ship-pr`.

**Archive** runs the `archive-specs` skill's script on the merged specs that you choose, and opens a pull request. Nothing changes on `main` until you merge it.

Runs also lists specs that have no issues yet. **Write issues** works on one spec at a time, in a checkout of its own, so it can run during a build. It has Claude run `/to-issues`, checks the result with `loop.sh --check`, and pushes it to the spec's branch. Nothing is pushed if the check fails, if Claude changed anything outside the spec, or if it has a question. A question shows on the page with Claude's explanation, and **Answer** starts the next attempt.

**When a run does not finish,** its card has the ways to go on. **Resume** continues a build, with a few more attempts for each issue. **Rewrite issue** has Claude run `/to-issues --replan` on the issue that the build is stuck on. **Dismiss** takes the card away and leaves the spec as it is.

To install or update it, run `pnpm --filter @thc/runner build`, copy `apps/runner` to the server, and run `sudo box/install.sh` there. An update ends the runs in progress. Approved repos and caps are in `/etc/spec-runner.json`. The first time, sign its user in:

```bash
sudo -iu spec-runner gh auth login
sudo -iu spec-runner gh auth setup-git
sudo -iu spec-runner claude     # then /login
```

## Feedback from another person's app

If you run a second THC for someone else, they can send feedback to your inbox, from a button in their Settings or through their agent's `send_feedback` tool. Each piece sends you a notification.

Make a directory for the socket and mount it into both THC containers and nowhere else. It can be read-only in theirs. Set `THC_FEEDBACK_SOCKET` in yours and `THC_FEEDBACK_TO` in theirs, both to the socket's path, and restart their Hermes so that it loads the tool.

- **Their app can only add feedback.** The socket answers one route. Never share the `THC_SOCKET` directory instead, because whoever can reach that socket can forge your identity.
- **Feedback is untrusted text.** Their agent reads email and web pages. Your inbox shows plain text, says when an agent sent it, and takes 20 pieces a day. **Discuss** quotes it in a draft that you send yourself.
- **The app does not check that they approved an agent's text.** The tool's description tells the agent to ask first.

## Connect Hermes

Put `API_SERVER_KEY`, `THC_WEBHOOK_SECRET` and `THC_MCP_TOKEN` in Hermes' `.env`, add this to its `config.yaml`, and restart it:

```yaml
platform_toolsets:
  api_server: [hermes-api-server, clarify]
  signal: [hermes-signal, no_mcp]   # cards draw only in this app

hooks:
  outbound:
    - name: thc
      url: http://127.0.0.1:4101/api/webhooks/hermes
      events: [on_session_prompt, on_session_prompt_settled, on_session_end]
      secret_env: THC_WEBHOOK_SECRET

mcp_servers:
  thc:
    url: http://127.0.0.1:4101/mcp
    headers:
      Authorization: "Bearer ${THC_MCP_TOKEN}"

platform_hints:
  api_server:
    replace: >-
      The client renders GitHub-flavored markdown. Use short paragraphs, lists and tables where they help.
```

Hermes' built-in hint for API sessions says to assume plain text, and `platform_hints.api_server.replace` overrides it. The override applies to every client of Hermes' API server, not only THC.

Things learned from Hermes 1.0.4:

- `/v1/runs` ignores a session's stored `system_prompt`. The persona is sent as `instructions` with every run.
- API sessions do not get the `clarify` tool unless `platform_toolsets` adds it.
- A steer that arrives after the last step comes back as `pending_steer`. The API sends it as the next message.

## Check when Hermes draws cards

After changing the instructions, the card schemas or the model, run this in the THC container's working directory:

```bash
node --import tsx scripts/card-check.ts
```

It sends 10 made-up prompts to the live Hermes, checks which interface tool each one leads to, and exits non-zero if any check fails. It never answers a question or an approval, and it deletes the sessions that it creates. It costs model tokens, and each finished turn, question or approval request sends a push notification.
