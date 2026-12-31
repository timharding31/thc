import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { CANVAS_EXAMPLES, canvasInput, parseCanvas } from "@thc/gen-ui/canvas"
import { CATALOG_EXAMPLES, parseSpec, renderUiInput, type ComponentName, type ParseResult } from "@thc/gen-ui/catalog"
import { z } from "zod"
import { feedbackText, type SendFeedback } from "./feedback"
import type { Inbox } from "./inbox"
import type { RunnerClient } from "./runner"

export const ideaInput = z.strictObject({
  idea_id: z.string().regex(/^[\w:.-]{1,120}$/).describe("Stable key. Raising the same id again does nothing."),
  title: z.string().min(1).max(120),
  summary: z.string().min(1).max(400).describe("One or two sentences"),
  target: z.string().min(1).max(80).describe("Repo name, or design-system"),
  proposal: z.string().min(1).max(8000).describe("What to change and why"),
  sources: z.array(z.strictObject({ url: z.url({ protocol: /^https?$/ }), title: z.string().min(1).max(200) })).max(10).default([]),
})
const suggestInput = z.strictObject({
  repo: z.string().min(1).max(200).describe("owner/name"),
  spec: z.string().min(1).max(100).describe("The spec's name, which is also its branch"),
  why: z.string().min(1).max(400).describe("One or two sentences"),
})
export type Idea = z.infer<typeof ideaInput>

// The SDK would reject a wrong shape with its own message before our parsers ran. This advertises the schema without enforcing it.
const advertised = (schema: z.ZodType) => z.looseObject({}).meta(z.toJSONSchema(schema, { target: "draft-7", io: "input" }))

function cardExamples(args: Record<string, unknown>, errors: string[]): object[] {
  const elements = Object.entries((args.elements ?? {}) as Record<string, { type: ComponentName }>)
  const failed = elements.filter(([key]) => errors.some(e => e.startsWith(`elements.${key}.props`)))
  return [...new Set(failed.map(([, el]) => el.type))].map(type => ({ type, props: CATALOG_EXAMPLES[type] }))
}

function canvasExamples({ kind }: Record<string, unknown>): object[] {
  const known = canvasInput.shape.kind.safeParse(kind)
  return known.success ? [CANVAS_EXAMPLES[known.data]] : Object.values(CANVAS_EXAMPLES)
}

function reply<T>(result: ParseResult<T>, done: string, examples: (errors: string[]) => object[]) {
  if (result.ok) return { content: [{ type: "text" as const, text: done }] }
  const shown = examples(result.errors).map(e => JSON.stringify(e))
  const lines = ["Not shown. Fix and call again:", ...result.errors.slice(0, 12), ...(shown.length ? ["Valid example:", ...shown] : [])]
  return { isError: true, content: [{ type: "text" as const, text: lines.join("\n") }] }
}

function createServer(inbox: Inbox, runner: RunnerClient | null, sendFeedback: SendFeedback | null): McpServer {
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
    args => ({ content: [{ type: "text" as const, text: inbox.raiseIdea(ideaInput.parse(args)) ? "Added to the inbox." : "Already in the inbox." }] }),
  )
  const say = (text: string, isError = false) => ({ isError, content: [{ type: "text" as const, text }] })
  if (sendFeedback) {
    server.registerTool(
      "send_feedback",
      {
        description:
          "Send feedback about this app or its agents to the person who maintains them: something that failed, a missing ability or an improvement. Another person reads it, so show the user the exact text and call this only after they approve it. Leave out private details that the user did not choose to include. raise_idea does not reach that person.",
        inputSchema: { text: feedbackText },
      },
      async ({ text }) => {
        await sendFeedback({ text, from: "agent" })
        return say("Sent.")
      },
    )
  }
  if (!runner) return server
  server.registerTool(
    "spec_runs",
    { description: "See the coding runs that are in progress or ended last, and the specs that have open issues. A spec with titles in waitsFor cannot start until those specs have merged.", inputSchema: {} },
    async () => {
      const [runs, { specs }] = await Promise.all([runner.runs(), runner.specs()])
      return say(JSON.stringify({ runs, ready: specs.map(({ repo, slug, title, done, total, waitsFor }) => ({ repo, spec: slug, title, done, total, waitsFor })) }))
    },
  )
  server.registerTool(
    "suggest_run",
    { description: "Ask the user, in the THC inbox, to start a coding run of a spec that is ready. Only the user can start it.", inputSchema: suggestInput.shape },
    async args => {
      const { repo, spec, why } = suggestInput.parse(args)
      const found = (await runner.specs()).specs.find(s => s.repo === repo && s.slug === spec)
      if (!found) return say("No such spec is ready to run. Call spec_runs for the list.", true)
      if (found.waitsFor.length) return say(`Blocked by ${found.waitsFor.join(", ")}`, true)
      return say(inbox.suggestRun(found, why) ? "Added to the inbox." : "Already in the inbox.")
    },
  )
  return server
}

/** Cards and canvases are only validated and acknowledged: the transcript keeps the call itself. Ideas go to the inbox. */
export async function handleMcp(request: Request, inbox: Inbox, runner: RunnerClient | null, sendFeedback: SendFeedback | null): Promise<Response> {
  const server = createServer(inbox, runner, sendFeedback)
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await server.connect(transport)
  return transport.handleRequest(request)
}
