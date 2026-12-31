import { rmSync } from "node:fs"
import { createAdaptorServer, serve } from "@hono/node-server"
import { createApp } from "./app"
import { loadConfig, loadPersonas } from "./config"
import { openDb } from "./db"
import { createHermes } from "./hermes"
import { createPush } from "./push"

const config = loadConfig()
const db = openDb(config.dbPath)
const { app, machine, feedback, threads, checkRuns } = createApp({
  config,
  db,
  hermes: createHermes(config),
  personas: loadPersonas(),
  push: createPush(db, config.pushContact),
})

const server = serve({ fetch: (config.socket ? machine : app).fetch, port: config.port, hostname: config.host }, info => {
  console.log(`thc listening on ${config.host}:${info.port}`)
  void threads.backfill()
})

const servers = [server]
for (const [socket, { fetch }] of [[config.socket, app], [config.feedbackSocket, feedback]] as const) {
  if (!socket) continue
  // A server that was killed leaves its socket file behind.
  rmSync(socket, { force: true })
  servers.push(createAdaptorServer({ fetch }).listen(socket, () => console.log(`thc listening on ${socket}`)))
}

if (config.runnerSocket) setInterval(() => void checkRuns().catch(err => console.error("run check failed", (err as Error).message)), 15_000)

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    let open = servers.length
    for (const server of servers) {
      server.close(() => --open || process.exit(0))
      // Open event streams never finish on their own.
      if ("closeAllConnections" in server) server.closeAllConnections()
    }
  })
}
