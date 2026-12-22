import { serve } from "@hono/node-server"
import { createApp } from "./app"
import { loadConfig, loadPersonas } from "./config"
import { openDb } from "./db"
import { createHermes } from "./hermes"
import { createPush } from "./push"

const config = loadConfig()
const db = openDb(config.dbPath)
const { app, threads } = createApp({
  config,
  db,
  hermes: createHermes(config),
  personas: loadPersonas(),
  push: createPush(db, config.pushContact),
})

const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, info => {
  console.log(`thc listening on ${config.host}:${info.port}`)
  void threads.backfill()
})

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
    // Open event streams never finish on their own.
    if ("closeAllConnections" in server) server.closeAllConnections()
  })
}
