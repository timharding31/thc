import { serve } from "@hono/node-server"
import { Hono } from "hono"
import { cors } from "hono/cors"
import { PERSONAS } from "./personas"
import { readMemory, writeMemory, type MemoryTarget } from "./memory"
import { ingestHermesWebhook, listWebhookInbox, verifyWebhookSignature } from "./webhooks"
import { hermesConfig, proxyToHermes } from "./hermes"

const app = new Hono()
const PORT = Number(process.env.THC_API_PORT || 4101)
const WEBHOOK_SECRET = process.env.THC_WEBHOOK_SECRET || ""

app.use("/api/*", cors())

app.get("/api/health", async c => {
  const cfg = hermesConfig()
  let hermesReachable = false
  try {
    const r = await proxyToHermes("/health", { signal: AbortSignal.timeout(1200) })
    hermesReachable = r.ok
  } catch {
    hermesReachable = false
  }
  return c.json({
    ok: true,
    hermesUrl: cfg.url,
    hermesReachable,
    hermesConfigured: cfg.configured,
    webhookSigned: Boolean(WEBHOOK_SECRET),
  })
})

app.get("/api/personas", c => c.json({ personas: PERSONAS }))

// Local ~/.hermes/memories/USER.md & MEMORY.md inspector/editor
app.get("/api/memory/:target", async c => {
  const target = c.req.param("target") as MemoryTarget
  if (target !== "user" && target !== "memory") {
    return c.json({ error: "target must be 'user' or 'memory'" }, 400)
  }
  return c.json(await readMemory(target))
})

app.put("/api/memory/:target", async c => {
  const target = c.req.param("target") as MemoryTarget
  if (target !== "user" && target !== "memory") {
    return c.json({ error: "target must be 'user' or 'memory'" }, 400)
  }
  const body = (await c.req.json()) as { entries?: string[] }
  if (!Array.isArray(body.entries)) {
    return c.json({ error: "entries array required" }, 400)
  }
  try {
    return c.json(await writeMemory(target, body.entries))
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Failed to save" }, 400)
  }
})

// Outbound webhook receiver for hooks.outbound: in ~/.hermes/config.yaml
app.post("/api/webhooks/hermes", async c => {
  const raw = await c.req.text()
  const sig = c.req.header("X-Hermes-Signature-256")
  if (!verifyWebhookSignature(raw, sig, WEBHOOK_SECRET)) {
    return c.json({ error: "Invalid signature" }, 401)
  }
  const payload = JSON.parse(raw) as Record<string, unknown>
  const deliveryId = c.req.header("X-Hermes-Delivery")
  const result = ingestHermesWebhook(payload, deliveryId)
  return c.json({ ok: true, ...result })
})

app.get("/api/inbox/webhooks", c => c.json({ items: listWebhookInbox() }))

// Proxy stock Hermes session & run endpoints (SSE-safe)
app.all("/api/hermes/*", async c => {
  const upstreamPath = c.req.path.replace(/^\/api\/hermes/, "") + (new URL(c.req.url).search || "")
  const method = c.req.method
  const hasBody = method !== "GET" && method !== "HEAD"
  try {
    const res = await proxyToHermes(upstreamPath, {
      method,
      body: hasBody ? await c.req.text() : undefined,
      headers: {
        Accept: c.req.header("Accept") || "application/json",
        ...(c.req.header("Last-Event-ID") ? { "Last-Event-ID": c.req.header("Last-Event-ID")! } : {}),
      },
    })
    return new Response(res.body, {
      status: res.status,
      headers: {
        "Content-Type": res.headers.get("Content-Type") || "application/json",
        ...(res.headers.get("Content-Type")?.includes("text/event-stream")
          ? { "Cache-Control": "no-cache", Connection: "keep-alive" }
          : {}),
      },
    })
  } catch {
    return c.json({ error: "Hermes api_server unreachable" }, 502)
  }
})

serve({ fetch: app.fetch, port: PORT, hostname: "127.0.0.1" }, () => {
  console.log(`[@thc/api] listening on http://127.0.0.1:${PORT}`)
})
