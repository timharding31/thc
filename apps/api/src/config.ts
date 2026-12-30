import { readFileSync } from "node:fs"
import { lookSchema, type Look } from "@thc/gen-ui/look"
import { z } from "zod"

const env = process.env

function required(name: string): string {
  const value = env[name]
  if (!value) throw new Error(`${name} is not set`)
  return value
}

export interface CompleteConfig {
  url: string
  key: string
  model: string
}

export interface Config {
  port: number
  host: string
  hermesUrl: string
  hermesKey: string
  webhookSecret: string
  mcpToken: string
  /** Tailscale logins allowed in. Tailscale Serve sets the identity header and strips any the client sent. */
  allowedLogins: string[]
  /** Local development only: skips the identity check. */
  devNoAuth: boolean
  dbPath: string
  memoryDir: string
  mediaRoots: string[]
  /** Where uploads go. Hermes must see it at the same path. Empty turns uploads off. */
  uploadDir: string
  webDist: string
  /** The spec runner's Unix socket. Empty turns runs off. */
  runnerSocket: string
  /**
   * A Unix socket for Tailscale Serve. When set, the TCP port answers only Hermes' own routes,
   * so nothing else that can reach the port can forge the identity header. Empty leaves everything on the port.
   */
  socket: string
  /** The feedback socket of the maintainer's THC. Empty hides the feedback button and tool. */
  feedbackTo: string
  /** A Unix socket where another person's THC can add feedback to this inbox, and do nothing else. Empty takes none. */
  feedbackSocket: string
  pushContact: string
  /** Optional fast OpenAI-compatible model for inline autocomplete and reply suggestions. */
  complete: CompleteConfig | null
}

export function loadConfig(): Config {
  const devNoAuth = env.THC_DEV_NO_AUTH === "1"
  const allowedLogins = (env.THC_ALLOWED_LOGINS ?? "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean)
  if (!devNoAuth && !allowedLogins.length) throw new Error("THC_ALLOWED_LOGINS is not set")
  const completeUrl = (env.THC_COMPLETE_URL ?? "").trim().replace(/\/$/, "")
  const completeModel = (env.THC_COMPLETE_MODEL ?? "").trim()
  return {
    port: Number(env.THC_PORT || 4101),
    host: env.THC_HOST || "127.0.0.1",
    hermesUrl: (env.HERMES_API_URL || "http://127.0.0.1:8642").replace(/\/$/, ""),
    hermesKey: required("HERMES_API_KEY"),
    webhookSecret: required("THC_WEBHOOK_SECRET"),
    mcpToken: required("THC_MCP_TOKEN"),
    allowedLogins,
    devNoAuth,
    dbPath: env.THC_DB || "./thc.db",
    memoryDir: env.THC_MEMORY_DIR || "/opt/data/memories",
    mediaRoots: (env.THC_MEDIA_ROOTS ?? "").split(",").map(s => s.trim()).filter(Boolean),
    uploadDir: env.THC_UPLOAD_DIR || "",
    webDist: env.THC_WEB_DIST || new URL("../../web/dist", import.meta.url).pathname,
    runnerSocket: env.THC_RUNNER_SOCKET || "",
    socket: env.THC_SOCKET || "",
    feedbackTo: env.THC_FEEDBACK_TO || "",
    feedbackSocket: env.THC_FEEDBACK_SOCKET || "",
    pushContact: env.THC_PUSH_CONTACT || "https://github.com/timharding31/thc",
    complete: completeUrl && completeModel ? { url: completeUrl, key: (env.THC_COMPLETE_KEY ?? "").trim(), model: completeModel } : null,
  }
}

/** What the user can edit. */
export const personaEdit = z.strictObject({
  name: z.string().trim().min(1).max(40),
  role: z.string().trim().max(80),
  look: lookSchema,
  systemPrompt: z.string().max(8000).default(""),
  defaultAssumptions: z.array(z.string().trim().min(1).max(120)).max(6).default([]),
  starters: z.array(z.string().trim().min(1).max(200)).max(4).default([]),
})
export const personaSchema = personaEdit.extend({
  id: z.string().regex(/^[\w-]{1,40}$/),
  model: z.strictObject({ provider: z.string(), model: z.string() }).optional(),
})
export type Persona = z.infer<typeof personaSchema>

/** Older persona files name a picture instead of a look. */
const PICTURES: Record<string, Look> = {
  "/avatars/hermes-blue.webp": { color: "#2f62d9", headwear: { item: "wings" }, clothing: { item: "cape" }, prop: { item: "quill" } },
  "/avatars/cooking-red.webp": { color: "#c93636", headwear: { item: "toque" }, neckwear: { item: "kerchief" }, clothing: { item: "chef" }, prop: { item: "bowl" } },
  "/avatars/coding-mint-green.webp": { color: "#2fae80", eyewear: { item: "glasses" }, clothing: { item: "hoodie" }, prop: { item: "keyboard" } },
}
const filePersona = z.preprocess(value => {
  if (typeof value !== "object" || value === null || !("avatar" in value)) return value
  const { avatar, ...rest } = value
  return { look: PICTURES[String(avatar)] ?? { color: "#2f62d9" }, ...rest }
}, personaSchema)

/** The agents of a new database. THC_PERSONAS_FILE holds private prompts. The repo ships generic examples only. */
export function loadPersonas(): Persona[] {
  const file = env.THC_PERSONAS_FILE || new URL("../personas.example.json", import.meta.url).pathname
  return z.array(filePersona).min(1).parse(JSON.parse(readFileSync(file, "utf8")))
}
