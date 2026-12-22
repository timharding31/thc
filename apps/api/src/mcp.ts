import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { canvasInput, parseCanvas } from "@thc/gen-ui/canvas"
import { parseSpec, renderUiInput, type ParseResult } from "@thc/gen-ui/catalog"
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

function reply<T>(result: ParseResult<T>, done: string) {
  return result.ok
    ? { content: [{ type: "text" as const, text: done }] }
    : { isError: true, content: [{ type: "text" as const, text: `Not shown. Fix and call again:\n${result.errors.slice(0, 12).join("\n")}` }] }
}

function createServer(raiseIdea: (idea: Idea) => boolean): McpServer {
  const server = new McpServer({ name: "thc", version: "0.1.0" })
  server.registerTool(
    "render_ui",
    { description: "Draw cards (metrics, tables, choices, confirmations, assumptions) in the THC app thread.", inputSchema: renderUiInput.shape },
    args => reply(parseSpec(args), "Shown to the user."),
  )
  server.registerTool(
    "set_canvas",
    { description: "Pin an editable table or document beside the THC app thread, or replace one.", inputSchema: canvasInput.shape },
    args => reply(parseCanvas(args), "Pinned. The user can edit it; their edits arrive with their next message."),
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
