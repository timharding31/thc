import crypto from "node:crypto"

export interface InboxItem {
  id: string
  bucket: "needs_you" | "worth_seeing" | "history"
  personaId: "hermes" | "meals" | "code"
  title: string
  summary: string
  kind: "approval" | "clarify" | "draft" | "webhook"
  source: string
  timestamp: string
  sessionId?: string
  runId?: string
  command?: string
  resolved?: boolean
}

const seenDeliveries = new Set<string>()
const webhookInbox: InboxItem[] = []

export function verifyWebhookSignature(rawBody: string, header: string | undefined, secret: string): boolean {
  if (!secret) return true
  if (!header) return false
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("hex")
  const a = Buffer.from(expected)
  const b = Buffer.from(header)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export function ingestHermesWebhook(payload: Record<string, unknown>, deliveryId?: string): { duplicate: boolean; item?: InboxItem } {
  const id = deliveryId || String(payload.delivery_id || crypto.randomUUID())
  if (seenDeliveries.has(id)) return { duplicate: true }
  seenDeliveries.add(id)
  if (seenDeliveries.size > 500) {
    const first = seenDeliveries.values().next().value
    if (first) seenDeliveries.delete(first)
  }

  const eventName = String(payload.hook_event_name || payload.event || "hermes.event")
  const extra = (payload.extra && typeof payload.extra === "object" ? payload.extra : {}) as Record<string, unknown>
  const platform = String(extra.platform || "gateway")
  const item: InboxItem = {
    id,
    bucket: eventName.includes("approval") || eventName.includes("clarify") ? "needs_you" : "worth_seeing",
    personaId: "hermes",
    title: `${eventName} (${platform})`,
    summary: String(extra.summary || payload.session_id || "Lifecycle event received"),
    kind: "webhook",
    source: `${platform} webhook`,
    timestamp: String(payload.timestamp || new Date().toISOString()),
    sessionId: payload.session_id ? String(payload.session_id) : undefined,
  }
  webhookInbox.unshift(item)
  if (webhookInbox.length > 50) webhookInbox.pop()
  return { duplicate: false, item }
}

export function listWebhookInbox(): InboxItem[] {
  return webhookInbox
}
