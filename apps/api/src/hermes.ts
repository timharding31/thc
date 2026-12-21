const HERMES_API_URL = (process.env.HERMES_API_URL || "http://127.0.0.1:8642").replace(/\/$/, "")
const HERMES_API_KEY = process.env.HERMES_API_KEY || ""

export function hermesConfig() {
  return {
    url: HERMES_API_URL,
    configured: Boolean(HERMES_API_KEY),
  }
}

export async function proxyToHermes(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (HERMES_API_KEY) {
    headers.set("Authorization", `Bearer ${HERMES_API_KEY}`)
  }
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json")
  }
  return fetch(`${HERMES_API_URL}${path}`, { ...init, headers })
}
