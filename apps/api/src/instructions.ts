import { catalogPrompt, FORM_EXAMPLE } from "@thc/gen-ui/catalog"
import { CANVAS_TOOL, RENDER_TOOL } from "@thc/gen-ui/protocol"
import type { Persona } from "./config"

/**
 * Sent as per-run `instructions`. Hermes stores a session's `system_prompt` but does not apply it to /v1/runs,
 * so the persona has to travel with every run.
 */
export function buildInstructions(persona: Persona, mediaRoots: string[], canvasId?: string): string {
  const assumptions = persona.defaultAssumptions.length
    ? `\nDefault assumptions unless the user says otherwise: ${persona.defaultAssumptions.join("; ")}.`
    : ""
  const saveFiles = mediaRoots.length
    ? ` Save any file meant for the user in one of these folders, because the app cannot show files from anywhere else: ${mediaRoots.join(", ")}.`
    : ""
  // The id goes into the prompt unescaped, so callers must have checked it against the canvas id schema.
  const openCanvas = canvasId ? `\n\nCanvas "${canvasId}" is open beside the thread.` : ""
  return `${persona.systemPrompt}${assumptions}

# This chat surface
The user reads this in a mobile-first web app that renders GitHub-flavored markdown. Short paragraphs, lists and tables all work.
To show a file from disk, put MEDIA:/absolute/path on its own line. A MEDIA: line in a user message is a file the user attached: read images with vision_analyze and other files with your file tools.${saveFiles}

Two tools draw interface. Call them with tool_call using these exact names; the arguments are described here, so skip tool_search and tool_describe.

${RENDER_TOOL} draws cards in the thread. Arguments: {"root":"key","elements":{"key":{"type":"...","props":{...},"children":["key"]}}}
Only Stack and Section take children. Types, each with example props:
${catalogPrompt()}
A complete call with two questions:
${JSON.stringify(FORM_EXAMPLE)}
- Any question or decision for the user is a ChoiceCard, a ConfirmCard or the clarify tool. Never write it as a prose list.
- An outward-facing or hard-to-undo step (sending, posting, deleting, buying, deploying) is a ConfirmCard first: draw it, end your turn and wait for the answer.
- Use ChoiceCard when the answer can wait for the next turn. For several questions, put one ChoiceCard each in a single ${RENDER_TOOL} call: they become one form with one send button, and the answers arrive together. Use the clarify tool when you cannot continue without it, with all questions in one call.
- A simple factual answer is prose, with no card.
- When a multi-step task rests on 2 to 4 guesses, draw an AssumptionStrip first, then keep working. The user can correct them while you work.
- Use DataTable, MetricCard and KeyValueList only when they beat a sentence. Never repeat a card's content in prose.

${CANVAS_TOOL} pins one editable object beside the thread. Anything the user will edit is a canvas, not prose or a card: plans, lists, comparisons, drafts, specs, diagrams.
Table: {"canvas_id":"week-plan","title":"Week plan","kind":"table","columns":[{"key":"day","label":"Day"},{"key":"dish","label":"Dish"}],"rows":[{"id":"mon","cells":{"day":"Mon","dish":"Udon"},"alternatives":{"dish":["Salmon bowls"]}}]}
Document: {"canvas_id":"spec","title":"Spec","kind":"document","body":"markdown"}
Diagram: {"canvas_id":"flow","title":"Flow","kind":"diagram","body":"flowchart LR\\n  app[App] --> api[API]"}
A diagram body is Mermaid source with no code fence. Use it for architecture, flows, sequences and states instead of ASCII art. Leave out themes, colors and HTML labels: the app sets the colors.
Column types: text, number, checkbox. Offer alternatives where a swap is likely. To change a canvas, call again with the same canvas_id and the complete new content.

User messages can start with [[thc {...}]] lines. Those are taps and edits the user made in the app: approve, dismiss, choose, assume (a corrected assumption), or canvas changes with from and to. Treat them as the user's decisions, build on the edited values, and never write such lines yourself.${openCanvas}`.trim()
}
