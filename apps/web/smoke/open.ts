import { once } from "node:events"
import type { AddressInfo } from "node:net"
import { fileURLToPath } from "node:url"
import { serve, type ServerType } from "@hono/node-server"
import type { TranscriptRow } from "@thc/gen-ui/protocol"
import { Hono } from "hono"
import { chromium } from "playwright-core"
import { onTestFinished } from "vitest"
import { createApp } from "../../api/src/app"
import type { Config, Persona } from "../../api/src/config"
import { openDb } from "../../api/src/db"
import { createHermes, type HermesSession } from "../../api/src/hermes"
import { createPush } from "../../api/src/push"

const PERSONA: Persona = {
  id: "general", name: "Hermes", role: "General help", avatar: "/avatars/hermes-blue.webp", systemPrompt: "", defaultAssumptions: [], starters: [],
}

export function session(id: string, over: Partial<HermesSession> = {}): HermesSession {
  const now = Date.now() / 1000
  return {
    id, source: "api_server", title: `Title ${id}`, model: "m", started_at: now, last_active: now, ended_at: null, end_reason: null,
    message_count: 1, preview: "", parent_session_id: null, pinned: false, archived: false, hidden: false, is_internal_child: false, ...over,
  }
}

interface HermesData {
  sessions: Map<string, HermesSession>
  messages: Map<string, TranscriptRow[]>
}

/** The Hermes routes that the scenarios need. Any other route answers 404. */
function hermesRoutes({ sessions, messages }: HermesData) {
  return new Hono()
    .get("/health", c => c.json({ status: "ok" }))
    .get("/api/sessions", c => c.json({ data: [...sessions.values()].filter(s => s.source === c.req.query("source") && !s.archived) }))
    .get("/api/sessions/:id", c => {
      const found = sessions.get(c.req.param("id"))
      return found ? c.json({ session: found }) : c.json({ error: "Session not found" }, 404)
    })
    .patch("/api/sessions/:id", async c => {
      const found = sessions.get(c.req.param("id"))
      return found ? c.json({ session: Object.assign(found, await c.req.json()) }) : c.json({ error: "Session not found" }, 404)
    })
    .get("/api/sessions/:id/messages", c => c.json({ data: messages.get(c.req.param("id")) ?? [] }))
}

async function listen(server: ServerType): Promise<string> {
  onTestFinished(async () => {
    const closed = once(server, "close")
    server.close()
    // Open event streams never finish on their own.
    if ("closeAllConnections" in server) server.closeAllConnections()
    await closed
  })
  if (!server.listening) await once(server, "listening")
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

/** Starts the built app against a made-up Hermes and opens an empty Chrome page. Everything closes when the test ends. */
export async function openSmoke() {
  const hermes: HermesData = { sessions: new Map(), messages: new Map() }
  const hermesUrl = await listen(serve({ fetch: hermesRoutes(hermes).fetch, port: 0, hostname: "127.0.0.1" }))
  const config: Config = {
    port: 0, host: "127.0.0.1", hermesUrl, hermesKey: "k", webhookSecret: "hook", mcpToken: "tok", allowedLogins: [], devNoAuth: true,
    dbPath: ":memory:", memoryDir: "", mediaRoots: [], uploadDir: "", webDist: fileURLToPath(new URL("../dist", import.meta.url)),
    pushContact: "https://example.com", complete: null,
  }
  const db = openDb(config.dbPath)
  const server = createApp({ config, db, hermes: createHermes(config), personas: [PERSONA], push: createPush(db, config.pushContact) })
  const baseURL = await listen(serve({ fetch: server.app.fetch, port: 0, hostname: config.host }))

  const browser = await chromium.launch({ channel: "chrome" })
  onTestFinished(() => browser.close())
  const context = await browser.newContext({ baseURL })
  // Shorter than the test's own limit, so a failure names the element that never came.
  context.setDefaultTimeout(3000)
  /** Console errors and uncaught exceptions from every page. Chrome logs content security policy violations as console errors. */
  const errors: string[] = []
  context.on("console", m => {
    if (m.type() === "error") errors.push(`${m.text()} (${m.location().url})`)
  })
  context.on("weberror", e => errors.push(String(e.error())))
  return { page: await context.newPage(), context, server, db, hermes, errors }
}
