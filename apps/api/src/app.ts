import { createReadStream } from "node:fs"
import { timingSafeEqual } from "node:crypto"
import { Readable } from "node:stream"
import path from "node:path"
import { serveStatic } from "@hono/node-server/serve-static"
import { id as canvasId } from "@thc/gen-ui/canvas"
import { Hono, type ErrorHandler } from "hono"
import { bodyLimit } from "hono/body-limit"
import { compress } from "hono/compress"
import { createMiddleware } from "hono/factory"
import { secureHeaders } from "hono/secure-headers"
import { streamSSE } from "hono/streaming"
import { z } from "zod"
import { contextFromMessages, createCompleter, type Completer } from "./complete"
import { personaEdit, type Config, type Persona } from "./config"
import type { Db } from "./db"
import { EventBus } from "./events"
import { createFeedbackSender, feedbackInput, feedbackText } from "./feedback"
import { HermesError, type Hermes } from "./hermes"
import { createInbox, suggestionId, verifySignature } from "./inbox"
import { handleMcp } from "./mcp"
import { resolveMedia, saveUpload } from "./media"
import { MEMORY_FILES, MemoryConflict, MemoryInvalid, readMemory, writeMemory, type MemoryTarget } from "./memory"
import { createPersonas } from "./personas"
import type { Push } from "./push"
import { createRunnerClient } from "./runner"
import { createThreads } from "./threads"
import { createVoice } from "./voice"

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

const text = z.string().trim().min(1).max(100_000)
const modelPick = z.strictObject({ provider: z.string().min(1).max(100), model: z.string().min(1).max(200) })

export function createApp({
  config,
  db,
  hermes,
  personas: seed,
  push,
  completer = createCompleter(config.complete),
  settleMs,
}: {
  config: Config
  db: Db
  hermes: Hermes
  /** The agents of a new database. */
  personas: Persona[]
  push: Push
  completer?: Completer
  settleMs?: number
}) {
  const bus = new EventBus()
  const personas = createPersonas(db, seed)
  const voice = createVoice(db, personas.all, completer, bus)
  const threads = createThreads(db, hermes, personas.all, config.mediaRoots, bus, voice.refreshSoon)
  const inbox = createInbox(db, hermes, threads, push, bus, settleMs)
  const runner = config.runnerSocket ? createRunnerClient(config.runnerSocket) : null
  const sendFeedback = config.feedbackTo ? createFeedbackSender(config.feedbackTo) : null
  const suggestionCache = new Map<string, string[]>()
  const app = new Hono()

  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        // No remote images: a prompt-injected reply must not be able to leak data through an image URL.
        imgSrc: ["'self'", "data:", "blob:"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        frameAncestors: ["'none'"],
      },
      referrerPolicy: "no-referrer",
    }),
  )
  app.use(compress())
  const limit = bodyLimit({ maxSize: 2 * 1024 * 1024 })
  const uploadLimit = bodyLimit({ maxSize: 25 * 1024 * 1024, onError: c => c.json({ error: "Files can be up to 25 MB" }, 413) })
  app.use((c, next) => (c.req.path === "/api/uploads" ? uploadLimit : limit)(c, next))
  const onError: ErrorHandler = (err, c) => {
    if (err instanceof HermesError) return c.json({ error: err.message, code: err.code }, err.status as 400)
    if (err instanceof z.ZodError) return c.json({ error: err.issues[0]?.message ?? "Invalid request" }, 400)
    if (err instanceof SyntaxError) return c.json({ error: "Invalid JSON" }, 400)
    if (err instanceof MemoryConflict) return c.json({ error: err.message }, 409)
    if (err instanceof MemoryInvalid) return c.json({ error: err.message }, 400)
    console.error(err)
    return c.json({ error: "Something went wrong" }, 500)
  }
  app.onError(onError)

  // Machine routes: each has its own credential, and Hermes calls them over the private Docker network.
  app.get("/healthz", c => c.json({ ok: true }))
  app.post("/api/webhooks/hermes", async c => {
    const raw = await c.req.text()
    if (!verifySignature(raw, c.req.header("X-Hermes-Signature-256"), config.webhookSecret)) return c.json({ error: "Invalid signature" }, 401)
    const result = inbox.receive(raw)
    return c.json({ result }, result === "invalid" || result === "stale" ? 400 : 200)
  })
  app.all("/mcp", c => {
    if (!safeEqual(c.req.header("Authorization") ?? "", `Bearer ${config.mcpToken}`)) return c.json({ error: "Unauthorized" }, 401)
    return handleMcp(c.req.raw, inbox, runner, sendFeedback)
  })

  const api = new Hono()
  api.use(
    createMiddleware(async (c, next) => {
      if (!config.devNoAuth) {
        const login = c.req.header("Tailscale-User-Login")?.toLowerCase()
        if (!login || !config.allowedLogins.includes(login)) return c.json({ error: "Not allowed" }, 403)
      }
      // Browsers cannot send a custom header cross-site without a CORS preflight, which this server never grants.
      if (c.req.method !== "GET" && c.req.header("X-THC") !== "1") return c.json({ error: "Missing X-THC header" }, 403)
      await next()
    }),
  )

  api.get("/bootstrap", async c =>
    c.json({
      personas: personas.all.map(p => ({ id: p.id, name: p.name, role: p.role, look: p.look, defaultAssumptions: p.defaultAssumptions, starters: voice.starters(p) })),
      pushKey: push.publicKey,
      hermesReachable: await hermes.healthy(),
      uploads: Boolean(config.uploadDir),
      complete: completer.enabled,
      runs: runner !== null,
      feedback: sendFeedback !== null,
    }),
  )
  api.get("/personas/:id", c => {
    const { id: _id, model: _model, ...edit } = personas.get(c.req.param("id"))
    return c.json(edit)
  })
  api.post("/personas", async c => {
    const { id } = personas.create(personaEdit.parse(await c.req.json()))
    bus.emit({ type: "bootstrap" })
    return c.json({ id }, 201)
  })
  api.put("/personas/:id", async c => {
    personas.update(c.req.param("id"), personaEdit.parse(await c.req.json()))
    voice.refreshSoon()
    bus.emit({ type: "bootstrap" })
    return c.json({ ok: true })
  })
  api.delete("/personas/:id", c => {
    personas.remove(c.req.param("id"))
    voice.refreshSoon()
    // Its threads now belong to the first agent.
    for (const type of ["bootstrap", "threads", "inbox"] as const) bus.emit({ type })
    return c.json({ ok: true })
  })
  api.get("/models", async c => {
    const { providers, model, provider } = await hermes.models()
    return c.json({
      current: { provider, model },
      providers: providers.filter(p => p.authenticated && p.models.length).map(p => ({ slug: p.slug, name: p.name, models: p.models })),
    })
  })

  api.get("/events", c =>
    streamSSE(c, async stream => {
      const off = bus.subscribe(e => void stream.writeSSE({ data: JSON.stringify(e) }))
      stream.onAbort(off)
      await stream.writeSSE({ event: "ready", data: "{}" })
      while (!stream.aborted) {
        await stream.sleep(25_000)
        await stream.write(": keepalive\n\n")
      }
    }),
  )

  api.get("/canvases", c => c.json({ canvases: threads.canvases() }))
  api.get("/search", async c => c.json({ hits: await threads.search((c.req.query("q") ?? "").slice(0, 200)) }))
  api.get("/threads", async c => c.json({ threads: await threads.list() }))
  api.post("/threads", async c => {
    const body = z.strictObject({ personaId: z.string(), model: modelPick.optional() }).parse(await c.req.json())
    return c.json({ thread: await threads.create(body.personaId, body.model) }, 201)
  })
  api.get("/threads/archived", async c => c.json({ threads: await threads.archived() }))
  api.get("/threads/:id", async c => c.json(await threads.get(c.req.param("id"))))
  api.patch("/threads/:id", async c => {
    const patch = z
      .strictObject({ title: z.string().trim().min(1).max(120).optional(), pinned: z.boolean().optional(), archived: z.boolean().optional() })
      .parse(await c.req.json())
    await threads.update(c.req.param("id"), patch)
    return c.json({ ok: true })
  })
  api.delete("/threads/:id", async c => {
    await threads.remove(c.req.param("id"))
    return c.json({ ok: true })
  })
  api.post("/threads/:id/fork", async c => c.json({ thread: await threads.fork(c.req.param("id")) }, 201))
  api.put("/threads/:id/model", async c => {
    const { provider, model } = modelPick.parse(await c.req.json())
    await threads.setModel(c.req.param("id"), provider, model)
    return c.json({ ok: true })
  })
  api.post("/threads/:id/seen", c => {
    threads.seen(c.req.param("id"))
    return c.json({ ok: true })
  })
  api.post("/threads/:id/messages", async c => {
    const body = z.strictObject({ text, clientId: z.string().regex(/^[\w-]{8,64}$/), canvasId: canvasId.optional() }).parse(await c.req.json())
    return c.json(await threads.send(c.req.param("id"), body.text, body.clientId, body.canvasId), 202)
  })
  api.get("/threads/:id/suggestions", async c => {
    if (!completer.enabled) return c.json({ suggestions: [] })
    const id = c.req.param("id")
    const messages = await hermes.messages(id)
    const context = contextFromMessages(messages)
    if (!context.length || context.at(-1)?.role !== "assistant") return c.json({ suggestions: [] })
    const cacheKey = `${id}:${messages.at(-1)?.id ?? 0}`
    const cached = suggestionCache.get(cacheKey)
    if (cached) return c.json({ suggestions: cached })
    const suggestions = await completer.suggest({ context, voice: voice.samples(threads.personaOf(id).id) }, c.req.raw.signal)
    if (suggestions.length) {
      if (suggestionCache.size >= 100) {
        const oldest = suggestionCache.keys().next().value
        if (oldest !== undefined) suggestionCache.delete(oldest)
      }
      suggestionCache.set(cacheKey, suggestions)
    }
    return c.json({ suggestions })
  })
  api.post("/complete", async c => {
    if (!completer.enabled) return c.json({ completion: "" })
    const body = z
      .strictObject({
        text: z.string().min(1).max(2000),
        context: z.array(z.strictObject({ role: z.enum(["user", "assistant"]), text: z.string().max(1000) })).max(6).default([]),
        personaId: z.string().max(60).optional(),
      })
      .parse(await c.req.json())
    const persona = personas.all.find(p => p.id === body.personaId)
    return c.json({ completion: await completer.complete({ text: body.text, context: body.context, persona, voice: voice.samples(body.personaId, body.text) }, c.req.raw.signal) })
  })

  api.get("/runs/:id/events", async c => {
    const upstream = new AbortController()
    c.req.raw.signal.addEventListener("abort", () => upstream.abort())
    const res = await hermes.events(c.req.param("id"), c.req.header("Last-Event-ID"), upstream.signal)
    // 204 tells EventSource to stop reconnecting. The client then reloads the transcript.
    if (res.status === 404) return c.body(null, 204)
    if (!res.ok || !res.body) throw new HermesError(502, "The event stream is not available")
    return new Response(res.body, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
    })
  })
  api.post("/runs/:id/answer", async c => {
    const body = z
      .discriminatedUnion("kind", [
        z.strictObject({ kind: z.literal("approval"), promptId: z.string(), generation: z.number().int(), value: z.enum(["once", "session", "always", "deny"]) }),
        z.strictObject({ kind: z.literal("clarify"), promptId: z.string(), generation: z.number().int(), value: z.string().max(8000) }),
      ])
      .parse(await c.req.json())
    const result = await hermes.answer(c.req.param("id"), body.kind, body.promptId, body.generation, body.value)
    inbox.resolve(body.promptId)
    return c.json(result)
  })
  api.post("/runs/:id/steer", async c => {
    const body = z.strictObject({ text }).parse(await c.req.json())
    return c.json(await hermes.steer(c.req.param("id"), body.text))
  })
  api.post("/runs/:id/stop", async c => c.json(await hermes.stop(c.req.param("id"))))

  api.get("/inbox", async c => {
    await inbox.reconcile().catch(() => {})
    const items = inbox.list()
    const runs: Record<string, string> = {}
    for (const item of items) {
      if (item.bucket === "needs_you" && !item.resolvedAt && item.platform === "api_server") {
        const run = await threads.activeRun(item.sessionId).catch(() => null)
        if (run) runs[item.id] = run.runId
      }
    }
    return c.json({ items: items.map(i => ({ ...i, runId: runs[i.id] ?? null })) })
  })
  api.post("/inbox/:id/discuss", async c => {
    const { personaId } = z.strictObject({ personaId: z.string() }).parse(await c.req.json())
    const id = c.req.param("id")
    if (!inbox.canDiscuss(id)) throw new HermesError(404, "No such inbox item")
    const thread = await threads.create(personaId)
    inbox.discuss(id, thread.id)
    return c.json({ thread }, 201)
  })
  api.post("/inbox/:id/resolve", c => {
    inbox.resolve(c.req.param("id"))
    return c.json({ ok: true })
  })

  api.post("/feedback", async c => {
    if (!sendFeedback) throw new HermesError(404, "Feedback is off")
    const { text } = z.strictObject({ text: feedbackText }).parse(await c.req.json())
    await sendFeedback({ text, from: "user" })
    return c.json({ ok: true })
  })

  api.get("/jobs", async c => c.json({ jobs: await hermes.jobs() }))
  api.patch("/jobs/:id", async c => {
    const patch = z
      .strictObject({ name: z.string().trim().min(1).max(200).optional(), schedule: z.string().trim().min(1).max(200).optional(), prompt: z.string().max(5000).optional() })
      .parse(await c.req.json())
    await hermes.updateJob(c.req.param("id"), patch)
    return c.json({ ok: true })
  })
  api.post("/jobs/:id/:action", async c => {
    await hermes.jobAction(c.req.param("id"), z.enum(["pause", "resume", "run"]).parse(c.req.param("action")))
    return c.json({ ok: true })
  })

  const specRunner = () => {
    if (!runner) throw new HermesError(404, "Spec runs are off")
    return runner
  }
  api.get("/specs", async c => c.json(await specRunner().specs()))
  api.get("/specs/runs", async c => c.json({ runs: await specRunner().runs() }))
  // Only these routes start a run. Hermes can suggest one through MCP, but it reads untrusted text, so it must not start any.
  api.post("/specs/start", async c => {
    const body = z.strictObject({ repo: z.string(), slug: z.string(), sha: z.string(), maxCost: z.number() }).parse(await c.req.json())
    await specRunner().start(body)
    inbox.resolve(suggestionId(body.repo, body.slug))
    return c.json({ ok: true }, 202)
  })
  api.post("/specs/issues", async c => {
    const body = z.strictObject({ repo: z.string(), slug: z.string(), sha: z.string(), maxCost: z.number(), note: z.string().max(8000), issueId: z.string().optional() }).parse(await c.req.json())
    await specRunner().writeIssues(body)
    return c.json({ ok: true }, 202)
  })
  api.post("/specs/archive", async c => {
    const body = z.strictObject({ repo: z.string(), slugs: z.array(z.string()).min(1) }).parse(await c.req.json())
    return c.json(await specRunner().archive(body))
  })
  api.post("/specs/dismiss", async c => {
    await specRunner().dismiss(z.strictObject({ id: z.string() }).parse(await c.req.json()).id)
    return c.json({ ok: true })
  })
  api.post("/specs/stop", async c => {
    await specRunner().stop(z.strictObject({ id: z.string() }).parse(await c.req.json()).id)
    return c.json({ ok: true })
  })
  api.post("/specs/comment", async c => {
    await specRunner().comment(z.strictObject({ id: z.string(), issueId: z.string(), text: z.string().trim().min(1).max(8000) }).parse(await c.req.json()))
    return c.json({ ok: true })
  })

  const target = (value: string): MemoryTarget => {
    if (!Object.hasOwn(MEMORY_FILES, value)) throw new HermesError(404, "No such memory file")
    return value as MemoryTarget
  }
  api.get("/memory/:target", async c => c.json(await readMemory(config.memoryDir, target(c.req.param("target")))))
  api.put("/memory/:target", async c => {
    const body = z.strictObject({ entries: z.array(z.string()).max(200), version: z.string() }).parse(await c.req.json())
    return c.json(await writeMemory(config.memoryDir, target(c.req.param("target")), body.entries, body.version))
  })

  api.post("/uploads", async c => {
    if (!config.uploadDir) throw new HermesError(404, "Uploads are off")
    const { file } = await c.req.parseBody()
    if (!(file instanceof File)) throw new HermesError(400, "No file")
    return c.json({ path: await saveUpload(config.uploadDir, file) }, 201)
  })
  api.get("/media", async c => {
    const media = await resolveMedia(c.req.query("path") ?? "", config.mediaRoots)
    if (!media) return c.json({ error: "Not available" }, 404)
    const inline = media.type.startsWith("image/") || media.type.startsWith("text/")
    return new Response(Readable.toWeb(createReadStream(media.file)) as ReadableStream, {
      headers: {
        "Content-Type": media.type,
        "Content-Length": String(media.size),
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(path.basename(media.file))}`,
        "Cache-Control": "private, max-age=300",
      },
    })
  })

  api.post("/push/subscribe", async c => {
    const sub = z
      .object({ endpoint: z.url({ protocol: /^https$/ }), keys: z.object({ p256dh: z.string(), auth: z.string() }) })
      .parse(await c.req.json())
    push.subscribe(sub)
    return c.json({ ok: true })
  })
  api.post("/push/unsubscribe", async c => {
    push.unsubscribe(z.object({ endpoint: z.string() }).parse(await c.req.json()).endpoint)
    return c.json({ ok: true })
  })
  api.post("/push/test", async c => {
    const sent = await push.send({ title: "THC", body: "Notifications work.", url: "/", tag: "test" })
    return c.json({ sent })
  })
  api.all("*", c => c.json({ error: "Not found" }, 404))
  app.route("/api", api)

  const root = path.relative(process.cwd(), config.webDist) || "."
  app.use("/assets/*", async (c, next) => {
    await next()
    if (c.res.ok) c.res.headers.set("Cache-Control", "public, max-age=31536000, immutable")
  })
  app.use(serveStatic({ root }))
  app.get("*", async (c, next) => {
    c.header("Cache-Control", "no-cache")
    return serveStatic({ root, path: "index.html" })(c, next)
  })

  /** What Hermes may reach. It shares a Docker network with this server, so there it could forge the identity header. */
  const machine = new Hono()
  for (const route of ["/healthz", "/api/webhooks/hermes", "/mcp"]) machine.all(route, c => app.fetch(c.req.raw))

  /** What another person's THC may reach, on a socket of its own. */
  const feedback = new Hono()
  feedback.onError(onError)
  feedback.post("/feedback", limit, async c => {
    if (!inbox.receiveFeedback(feedbackInput.parse(await c.req.json()))) return c.json({ error: "Too much feedback today. Try again tomorrow." }, 429)
    return c.json({ ok: true })
  })

  /** Tells the user when a run has ended. */
  async function checkRuns() {
    for (const run of (await runner?.runs()) ?? []) await inbox.runEnded(run)
  }

  return { app, machine, feedback, inbox, threads, voice, bus, checkRuns }
}
