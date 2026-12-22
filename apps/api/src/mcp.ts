import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { canvasInput, parseCanvas } from "@thc/gen-ui/canvas"
import { CATALOG_EXAMPLES, parseSpec, renderUiInput, type ComponentName, type ParseResult } from "@thc/gen-ui/catalog"
import { z } from "zod"

export const ideaInput = z.strictObject({
  idea_id: z.string().regex(/^[\w:.-]{1,120}$/).describe("Stable key. Raising the same id again does nothing."),
  title: z.string().min(1).max(120),
  summary: z.string().min(1).max(400).describe("One or two sentences"),
  target: z.string().min(1).max(80).describe("Repo name, or design-system"),
  proposal: z.string().min(1).max(8000).describe("What to change and why"),
  sources: z.array(z.strictObject({ url: z.url({ protocol: /^https?$/ }), title: z.string().min(1).max(200) })).max(10).default([]),
})
export type Idea = z.infer<typeof ideaInput>

// The SDK would reject a wrong shape with its own message before our parsers ran. This advertises the schema without enforcing it.
const advertised = (schema: z.ZodType) => z.looseObject({}).meta(z.toJSONSchema(schema, { target: "draft-7", io: "input" }))

const CANVAS_EXAMPLES = {
  table: { canvas_id: "week-plan", title: "Week plan", kind: "table", columns: [{ key: "task", label: "Task" }], rows: [{ id: "r1", cells: { task: "Book the room" } }] },
  document: { canvas_id: "draft", title: "Draft", kind: "document", body: "# Heading\n\nText" },
  diagram: { canvas_id: "flow", title: "Flow", kind: "diagram", body: "flowchart LR\n  app[App] --> api[API]" },
}

function cardExamples(args: Record<string, unknown>, errors: string[]): object[] {
  const elements = Object.entries((args.elements ?? {}) as Record<string, { type: ComponentName }>)
  const failed = elements.filter(([key]) => errors.some(e => e.startsWith(`elements.${key}.props`)))
  return [...new Set(failed.map(([, el]) => el.type))].map(type => ({ type, props: CATALOG_EXAMPLES[type] }))
}

function canvasExamples({ kind }: Record<string, unknown>): object[] {
  return kind === "table" || kind === "document" || kind === "diagram" ? [CANVAS_EXAMPLES[kind]] : Object.values(CANVAS_EXAMPLES)
}

function reply<T>(result: ParseResult<T>, done: string, examples: (errors: string[]) => object[]) {
  if (result.ok) return { content: [{ type: "text" as const, text: done }] }
  const shown = examples(result.errors).map(e => JSON.stringify(e))
  const lines = ["Not shown. Fix and call again:", ...result.errors.slice(0, 12), ...(shown.length ? ["Valid example:", ...shown] : [])]
  return { isError: true, content: [{ type: "text" as const, text: lines.join("\n") }] }
}

function createServer(raiseIdea: (idea: Idea) => boolean): McpServer {
  const server = new McpServer({ name: "thc", version: "0.1.0" })
  server.registerTool(
    "render_ui",
    { description: "Draw cards (metrics, tables, choices, confirmations, assumptions) in the THC app thread.", inputSchema: advertised(renderUiInput) },
    args => reply(parseSpec(args), "Shown to the user.", errors => cardExamples(args, errors)),
  )
  server.registerTool(
    "set_canvas",
    { description: "Pin an editable table, document or diagram beside the THC app thread, or replace one.", inputSchema: advertised(canvasInput) },
    args => reply(parseCanvas(args), "Pinned. The user can edit it; their edits arrive with their next message.", () => canvasExamples(args)),
  )
  server.registerTool(
    "raise_idea",
    { description: "Put an idea for one of the user's projects in the THC inbox, for the user to discuss or dismiss.", inputSchema: ideaInput.shape },
    args => ({ content: [{ type: "text" as const, text: raiseIdea(ideaInput.parse(args)) ? "Added to the inbox." : "Already in the inbox." }] }),
  )
  return server
}

/** Cards and canvases are only validated and acknowledged: the transcript keeps the call itself. Ideas go to the inbox. */
export async function handleMcp(request: Request, raiseIdea: (idea: Idea) => boolean): Promise<Response> {
  const server = createServer(raiseIdea)
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await server.connect(transport)
  return transport.handleRequest(request)
}
