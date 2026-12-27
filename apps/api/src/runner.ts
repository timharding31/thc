import { request } from "node:http"
import { text } from "node:stream/consumers"
import type { Run, SpecList, SpecRef } from "@thc/runner/types"
import { HermesError, isGone } from "./hermes"

export type RunnerClient = ReturnType<typeof createRunnerClient>

/** Talks to the spec runner on the host (apps/runner) over its Unix socket. */
export function createRunnerClient(socketPath: string) {
  async function call<T>(method: "GET" | "POST", path: string, body?: object): Promise<T> {
    const { status, raw } = await new Promise<{ status: number; raw: string }>((resolve, reject) => {
      const req = request({ socketPath, method, path, timeout: 60_000 }, res => {
        text(res).then(raw => resolve({ status: res.statusCode ?? 500, raw }), reject)
      })
      req.on("timeout", () => req.destroy(new Error("timed out")))
      req.on("error", reject)
      req.end(body && JSON.stringify(body))
    }).catch(err => {
      console.error("runner call failed", path, (err as Error).message)
      throw new HermesError(502, "The spec runner is not reachable")
    })
    const data = JSON.parse(raw) as T & { error?: string }
    if (status !== 200) throw new HermesError(status, data.error ?? "The spec runner failed")
    return data
  }

  return {
    async runs(): Promise<Run[]> {
      try {
        return (await call<{ runs: Run[] }>("GET", "/runs")).runs
      } catch (err) {
        if (!isGone(err)) throw err
        // The runner is updated by hand. One that is older than this app does one job at a time.
        const { run } = await call<{ run: Run | null }>("GET", "/run")
        return run ? [run] : []
      }
    },
    // The runner is updated by hand, so it can be older than this app and leave these out.
    async specs(): Promise<SpecList> {
      const list = { unplanned: [], merged: [], issuesCost: 0, ...(await call<Pick<SpecList, "specs" | "defaultCost" | "maxCost"> & Partial<SpecList>>("GET", "/specs")) }
      const withOrder = (specs: SpecRef[]) => specs.map(s => ({ ...s, waitsFor: s.waitsFor ?? [] }))
      return { ...list, specs: withOrder(list.specs), unplanned: withOrder(list.unplanned) }
    },
    start: (body: { repo: string; slug: string; sha: string; maxCost: number }) => call("POST", "/start", body),
    writeIssues: (body: { repo: string; slug: string; sha: string; maxCost: number; note: string; issueId?: string }) => call("POST", "/issues", body),
    archive: (body: { repo: string; slugs: string[] }) => call<{ prUrl: string }>("POST", "/archive", body),
    dismiss: (id: string) => call("POST", "/dismiss", { id }),
    stop: (id: string) => call("POST", "/stop", { id }),
    comment: (body: { id: string; issueId: string; text: string }) => call("POST", "/comment", body),
  }
}
