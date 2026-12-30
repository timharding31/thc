import { decodeMessage, type TranscriptRow } from "@thc/gen-ui/protocol"
import type { CompleteConfig } from "./config"

export interface ContextMessage {
  role: "user" | "assistant"
  text: string
}

export interface Completer {
  readonly enabled: boolean
  /** `voice` holds things the user typed to this agent before. */
  complete(input: { text: string; context: ContextMessage[]; persona?: { name: string; role: string; starters: string[] }; voice?: string[] }, signal?: AbortSignal): Promise<string>
  suggest(input: { context: ContextMessage[]; personaName?: string; voice?: string[] }, signal?: AbortSignal): Promise<string[]>
  /** First messages that the user may want to open this agent with. */
  open(input: { name: string; role: string; starters: string[]; openers: { text: string; times: number }[] }): Promise<string[]>
}

const COMPLETE_PROMPT =
  "You are an inline autocomplete engine for the box where the user writes to one of their AI agents. Continue the user's partial draft only when the rest is clear from the conversation, from a past message that begins the same way, or from the words of the draft itself. Never invent a task, name, topic or detail that the user did not write: finish the common phrase and stop there. You get the draft, then its last line again. Output ONLY that last line, copied exactly and then continued by 1 to 10 words: never wrap in quotes, never explain. If there is no clear continuation, output nothing: no suggestion is better than a wrong one."

const SUGGEST_PROMPT =
  "You generate 2 to 3 brief, natural follow-up replies the user might send next in this conversation. Return ONLY a JSON array of 2 to 3 short strings (each 2 to 8 words, conversational, no numbering). Tailor them directly to the assistant's latest reply."

const VOICE_PROMPT =
  " Write as this user would: match the wording, tone, capitalization and length of their past messages. When they are clearly repeating an earlier request, follow it. Do not bring in details from past messages that do not fit here."

export const OPEN_PROMPT =
  "You write the quick-start buttons for one of the user's AI agents. A tap sends the button's text as the first message of a new conversation. You get the messages the user opened past conversations with, newest first. Offer 3 that they are likely to send again. Return ONLY a JSON array of 3 different strings, each 2 to 9 words, in the user's own wording and tone. Prefer requests that come back, whether in the same words or in others. Leave out a request made once about one particular subject, such as a question that has been answered, unless a general form of it, without that subject, is something they would ask again. Fill the places that are left with the agent's default openings, word for word, or with general requests that fit its role if it has none. Each must make sense alone: no attachments, links, placeholders, or invented names and facts."

const LINE_CHARS = 80

/** The end of the draft that the model repeats, so that its answer shows whether a space comes next. */
export function lastLine(draft: string): string {
  const line = draft.trimEnd().split("\n").at(-1) ?? ""
  return line.length > LINE_CHARS ? line.slice(-LINE_CHARS).replace(/^\S*\s+/, "") : line
}

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/**
 * True when one source has every longer word that the completion adds or finishes. A small model invents tasks and
 * things even when told not to, so its word alone is not enough. "dinner" and "dinners" count as the same word.
 */
export function isGrounded(draft: string, completion: string, sources: string[]): boolean {
  const started = /^[\p{L}\p{N}]/u.test(completion) ? (/[\p{L}\p{N}]+$/u.exec(draft)?.[0] ?? "") : ""
  const added = words(started + completion).filter(w => w.length > 3)
  return sources.some(source => {
    const known = words(source).filter(w => w.length > 3)
    return added.every(w => known.some(k => k.startsWith(w) || w.startsWith(k)))
  })
}

/** Strips quotes, newlines, and the repeated draft from a raw completion. */
export function cleanCompletion(draft: string, raw: string): string {
  let out = raw.split(/\r?\n/)[0] ?? ""
  if ((out.startsWith('"') && out.endsWith('"')) || (out.startsWith("'") && out.endsWith("'"))) {
    out = out.slice(1, -1)
  }
  if (!out.trim()) return ""

  const line = lastLine(draft)
  if (line && out.trimStart().toLowerCase().startsWith(line.toLowerCase())) {
    out = out.trimStart().slice(line.length)
  } else {
    // If the model echoed the last partial/full word at the end of the draft, strip that overlap.
    const lastWord = /\S+$/.exec(draft)?.[0]
    if (lastWord && lastWord.length >= 2 && out.trimStart().toLowerCase().startsWith(lastWord.toLowerCase())) {
      const trimmed = out.trimStart()
      const after = trimmed.slice(lastWord.length)
      // With no space before it, the word can only be an echo, even a partial one ("ch" + "check").
      if (trimmed === out || !after || /^[\s.,!?;:)'"-]/.test(after)) out = after
    } else if (/^[\p{L}\p{N}]/u.test(out) && /\S$/.test(draft)) {
      // Without the repeated line, nothing says whether this finishes the last word or starts a new one.
      return ""
    }
  }

  if (/\s$/.test(draft)) out = out.replace(/^\s+/, "")
  out = out.replace(/\s+$/, "")
  return out.length > 120 ? out.slice(0, 120).replace(/\s+\S*$/, "") : out
}

/** Parses a JSON string array from a model reply, tolerating markdown code fences. */
export function parseSuggestions(raw: string): string[] {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
  const start = cleaned.indexOf("[")
  const end = cleaned.lastIndexOf("]")
  if (start < 0 || end <= start) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1))
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const seen = new Set<string>()
  const out: string[] = []
  // Gemini Flash-Lite often wraps the list twice: [["a", "b"]].
  for (const item of parsed.flat()) {
    if (typeof item !== "string") continue
    const text = item.replace(/\s+/g, " ").trim()
    if (text.length < 2 || text.length > 80) continue
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(text)
    if (out.length === 3) break
  }
  return out
}

/** Extracts up to the last 6 plain user/assistant text turns from a saved transcript. */
export function contextFromMessages(rows: TranscriptRow[], limit = 6): ContextMessage[] {
  const out: ContextMessage[] = []
  for (const row of rows) {
    if (row.role !== "user" && row.role !== "assistant") continue
    const raw = row.content ?? ""
    const text = (row.role === "user" ? decodeMessage(raw).text : raw).replace(/\s+/g, " ").trim()
    if (!text) continue
    out.push({ role: row.role, text: text.slice(0, 800) })
  }
  return out.slice(-limit)
}

function formatContext(context: ContextMessage[], personaName?: string): string {
  const lines = context.map(m => `${m.role === "user" ? "User" : personaName || "Assistant"}: ${m.text}`)
  return lines.join("\n")
}

const formatVoice = (voice: string[] = []) => (voice.length ? `The user's past messages:\n${voice.map(v => `- ${v}`).join("\n")}\n\n` : "")

export function createCompleter(config: CompleteConfig | null): Completer {
  if (!config) {
    return {
      enabled: false,
      complete: async () => "",
      suggest: async () => [],
      open: async () => [],
    }
  }

  async function chat(
    messages: { role: "system" | "user"; content: string }[],
    opts: { maxTokens: number; temperature: number; stop?: string[]; timeoutMs: number },
    signal?: AbortSignal,
  ): Promise<string> {
    const timeout = AbortSignal.timeout(opts.timeoutMs)
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
    const headers: Record<string, string> = { "Content-Type": "application/json" }
    if (config!.key) headers.Authorization = `Bearer ${config!.key}`
    try {
      const res = await fetch(`${config!.url}/chat/completions`, {
        method: "POST",
        headers,
        signal: combined,
        body: JSON.stringify({
          model: config!.model,
          messages,
          max_tokens: opts.maxTokens,
          temperature: opts.temperature,
          ...(opts.stop ? { stop: opts.stop } : {}),
        }),
      })
      if (!res.ok) {
        console.warn("complete failed", res.status, (await res.text()).slice(0, 300))
        return ""
      }
      const data = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string | null } }[] } | null
      return data?.choices?.[0]?.message?.content ?? ""
    } catch (err) {
      // The browser aborts on every keystroke. Only a timeout or a network error is worth a log line.
      if (!signal?.aborted) console.warn("complete failed", (err as Error).message)
      return ""
    }
  }

  return {
    enabled: true,
    async complete({ text, context, persona, voice }, signal) {
      if (text.trim().length < 2) return ""
      const history = formatContext(context.slice(-6), persona?.name)
      const agent = persona ? `Agent: ${persona.name}, ${persona.role}\n\n` : ""
      const user = `${history ? `Conversation:\n${history}\n\n` : ""}Draft: ${text}\n\nLast line: ${lastLine(text)}`
      const raw = await chat(
        [
          { role: "system", content: COMPLETE_PROMPT + (voice?.length ? VOICE_PROMPT : "") },
          { role: "user", content: agent + formatVoice(voice) + user },
        ],
        { maxTokens: 64, temperature: 0.2, stop: ["\n"], timeoutMs: 4000 },
        signal,
      )
      const completion = cleanCompletion(text, raw)
      return isGrounded(text, completion, [...(voice ?? []), ...(persona?.starters ?? []), history]) ? completion : ""
    },
    async suggest({ context, personaName, voice }, signal) {
      if (!context.length || context.at(-1)?.role !== "assistant") return []
      const history = formatContext(context.slice(-6), personaName)
      const raw = await chat(
        [
          { role: "system", content: SUGGEST_PROMPT + (voice?.length ? VOICE_PROMPT : "") },
          { role: "user", content: `${formatVoice(voice)}Conversation:\n${history}` },
        ],
        { maxTokens: 160, temperature: 0.4, timeoutMs: 8000 },
        signal,
      )
      return parseSuggestions(raw)
    },
    async open({ name, role, starters, openers }) {
      const past = openers.map(o => `- ${o.text} (${o.times > 1 ? `${o.times} times` : "once"})`).join("\n")
      const raw = await chat(
        [
          { role: "system", content: OPEN_PROMPT },
          { role: "user", content: `Agent: ${name}, ${role}\nDefault openings: ${JSON.stringify(starters)}\nPast openings:\n${past}` },
        ],
        { maxTokens: 160, temperature: 0.4, timeoutMs: 15_000 },
      )
      return parseSuggestions(raw)
    },
  }
}
