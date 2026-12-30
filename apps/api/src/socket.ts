import { request } from "node:http"
import { text } from "node:stream/consumers"

/** Sends a JSON request to an HTTP server on a Unix socket. */
export function callSocket(socketPath: string, method: "GET" | "POST", path: string, body?: object): Promise<{ status: number; raw: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ socketPath, method, path, timeout: 60_000 }, res => {
      text(res).then(raw => resolve({ status: res.statusCode ?? 500, raw }), reject)
    })
    req.on("timeout", () => req.destroy(new Error("timed out")))
    req.on("error", reject)
    req.end(body && JSON.stringify(body))
  })
}
