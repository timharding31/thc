export type PersonaId = "hermes" | "meals" | "code"

export interface Persona {
  id: PersonaId
  name: string
  role: string
  avatar: string
  defaultModel: string
  systemPrompt: string
  defaultAssumptions: string[]
}

export interface ToolStep {
  id: string
  tool: string
  preview: string
  durationMs: number
  kind?: "tool" | "genui"
}

export interface ClarifySlot {
  id: string
  label: string
  value: string | null
  choices: string[]
}

export interface ApprovalGate {
  id: string
  command: string
  reason: string
  status: "pending" | "once" | "session" | "denied"
}

export interface AssumptionItem {
  id: string
  label: string
  state: "applied" | "pending"
}

export interface Message {
  id: string
  role: "user" | "assistant"
  text: string
  timestamp: string
  tools?: ToolStep[]
  tokens?: number
  assumptions?: AssumptionItem[]
  clarify?: {
    templateBefore: string
    slots: ClarifySlot[]
    resumed?: boolean
  }
  approval?: ApprovalGate
}

export interface CanvasRow {
  id: string
  day: string
  title: string
  originalTitle?: string
  meta: string
  altTitle: string
  altMeta: string
}

export interface Thread {
  id: string
  personaId: PersonaId
  title: string
  model: string
  updatedAt: string
  forkedFrom?: string
  messages: Message[]
  canvas?: {
    id: string
    title: string
    rows: CanvasRow[]
  }
}

export interface InboxEntry {
  id: string
  bucket: "needs_you" | "worth_seeing" | "history"
  personaId: PersonaId
  title: string
  summary: string
  source: string
  timestamp: string
  threadId?: string
  kind: "approval" | "clarify" | "draft" | "webhook"
}

export interface MemoryDoc {
  target: "user" | "memory"
  file: string
  entries: string[]
  chars: number
  limit: number
}
