import webpush, { type PushSubscription } from "web-push"
import { now, type Db } from "./db"

export interface Notification {
  title: string
  body: string
  /** In-app path to open. */
  url: string
  /** A later notification with the same tag replaces this one. */
  tag: string
  /** The inbox row, if there is one. The app closes the notification when that row is resolved. */
  itemId?: string
  /** Lets the user answer an approval from the notification. */
  answer?: {
    runId: string
    promptId: string
    generation: number
    actions: { action: "once" | "deny"; title: string }[]
  }
}

export type Push = ReturnType<typeof createPush>

export function createPush(db: Db, contact: string) {
  const stored = db.prepare("SELECT value FROM settings WHERE key = 'vapid'").get() as { value: string } | undefined
  const keys: { publicKey: string; privateKey: string } = stored ? JSON.parse(stored.value) : webpush.generateVAPIDKeys()
  if (!stored) db.prepare("INSERT INTO settings (key, value) VALUES ('vapid', ?)").run(JSON.stringify(keys))
  const drop = db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?")

  return {
    publicKey: keys.publicKey,
    subscribe(sub: PushSubscription) {
      db.prepare("INSERT OR REPLACE INTO push_subscriptions (endpoint, subscription, created_at) VALUES (?, ?, ?)").run(
        sub.endpoint,
        JSON.stringify(sub),
        now(),
      )
    },
    unsubscribe(endpoint: string) {
      drop.run(endpoint)
    },
    /** Returns how many devices accepted the notification. */
    async send(note: Notification): Promise<number> {
      const rows = db.prepare("SELECT endpoint, subscription FROM push_subscriptions").all() as { endpoint: string; subscription: string }[]
      const results = await Promise.all(
        rows.map(async row => {
          try {
            await webpush.sendNotification(JSON.parse(row.subscription), JSON.stringify(note), {
              TTL: 3600,
              urgency: "high",
              vapidDetails: { subject: contact, ...keys },
            })
            return true
          } catch (err) {
            const status = (err as { statusCode?: number }).statusCode
            if (status === 404 || status === 410) drop.run(row.endpoint)
            else console.error("push failed", status ?? (err as Error).message)
            return false
          }
        }),
      )
      return results.filter(Boolean).length
    },
  }
}
