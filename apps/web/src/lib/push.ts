import { api } from "./api"

export type PushState = "unsupported" | "blocked" | "off" | "on"

export function pushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
}

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported"
  if (Notification.permission === "denied") return "blocked"
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager.getSubscription()) ? "on" : "off"
}

function decodeKey(key: string): Uint8Array<ArrayBuffer> {
  const base64 = key.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(key.length / 4) * 4, "=")
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0))
}

export async function enablePush(publicKey: string): Promise<PushState> {
  if ((await Notification.requestPermission()) !== "granted") return pushState()
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(publicKey) })
  await api.subscribe(subscription.toJSON())
  return "on"
}

export async function disablePush(): Promise<PushState> {
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.getSubscription()
  if (subscription) {
    await api.unsubscribe(subscription.endpoint)
    await subscription.unsubscribe()
  }
  return "off"
}

/** Closes this device's notifications that match. `sw.js` sets their data. */
export async function closeNotifications(match: (data: { url: string; itemId?: string }) => boolean) {
  if (!pushSupported()) return
  const registration = await navigator.serviceWorker.getRegistration()
  for (const shown of (await registration?.getNotifications()) ?? []) if (match(shown.data)) shown.close()
}
