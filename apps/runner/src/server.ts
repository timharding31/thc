import { createServer, type IncomingMessage, type Server } from "node:http"
import { Refused, type Runner } from "./runner.ts"

const MAX_BODY = 64 * 1024

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = ""
  for await (const chunk of req.setEncoding("utf8")) {
    raw += chunk
    if (raw.length > MAX_BODY) throw new Refused(413, "Too long")
  }
  try {
    return Object(JSON.parse(raw)) as Record<string, unknown>
  } catch {
    throw new Refused(400, "Invalid JSON")
  }
}

export function createRunnerServer(runner: Runner): Server {
  async function answer(req: IncomingMessage): Promise<unknown> {
    const route = `${req.method} ${req.url}`
    if (route === "GET /runs") return { runs: runner.runs() }
    if (route === "GET /specs") return runner.specs()
    if (req.method !== "POST") throw new Refused(404, "Not found")
    const body = await readBody(req)
    const text = (key: string) => {
      const value = body[key]
      if (typeof value !== "string" || !value.trim()) throw new Refused(400, `${key} is missing`)
      return value
    }
    if (route === "POST /archive") {
      if (!Array.isArray(body.slugs)) throw new Refused(400, "slugs is missing")
      return { prUrl: await runner.archive(text("repo"), body.slugs.map(String)) }
    }
    if (route === "POST /start") await runner.start(text("repo"), text("slug"), text("sha"), Number(body.maxCost))
    else if (route === "POST /issues") await runner.writeIssues(text("repo"), text("slug"), text("sha"), Number(body.maxCost), String(body.note ?? "").trim(), body.issueId ? text("issueId") : undefined)
    else if (route === "POST /dismiss") runner.dismiss(text("id"))
    else if (route === "POST /stop") runner.stop(text("id"))
    else if (route === "POST /comment") await runner.comment(text("id"), text("issueId"), text("text"))
    else throw new Refused(404, "Not found")
    return { ok: true }
  }

  return createServer((req, res) => {
    answer(req)
      .then(
        body => [200, body] as const,
        err => {
          if (err instanceof Refused) return [err.status, { error: err.message }] as const
          console.error(err)
          return [500, { error: "The runner failed. See its journal on the lab server." }] as const
        },
      )
      .then(([status, body]) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body)))
  })
}
