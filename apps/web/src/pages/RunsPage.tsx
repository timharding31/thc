import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { Issue, Outcome, Run, SpecList, SpecRef } from "@thc/runner/types"
import { Badge, Button, Input, Pressable, Sheet, Textarea, type Tone } from "@thc/ui"
import { Circle, CircleCheck, CircleDot, ExternalLink, GitPullRequest, ListPlus, Play, Square } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { Empty, ErrorNote, Page, SectionTitle } from "../components/Bits"
import { api } from "../lib/api"
import { keys, timeAgo, useNow, useWhenVisible } from "../lib/hooks"
import { closeNotifications } from "../lib/push"

const OUTCOMES: Record<Outcome, [string, Tone]> = {
  finished: ["Finished", "success"],
  stopped: ["Stopped", "neutral"],
  cost_cap: ["Cap reached", "warning"],
  stuck: ["Stuck", "danger"],
  interrupted: ["Interrupted", "warning"],
}

const dollars = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" })

function duration(seconds: number): string {
  const minutes = Math.max(0, Math.floor(seconds / 60))
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

export function RunsPage() {
  // The runner sends no events, so the page asks again.
  const { data: runs, error } = useQuery({ queryKey: keys.runs, queryFn: api.specRuns, refetchInterval: 5000 })
  const list = useQuery({ queryKey: keys.specs, queryFn: api.specs, refetchInterval: 60_000 })
  const active = runs?.filter(r => !r.endedAt) ?? []
  const activeIds = active.map(r => r.id).join()
  const client = useQueryClient()
  // A run that ends can move its spec to the other list.
  useEffect(() => void client.invalidateQueries({ queryKey: keys.specs }), [client, activeIds])
  const seen = useCallback(() => {
    if (runs?.length) void closeNotifications(n => n.url === "/runs").catch(err => console.warn("close notifications failed", err))
  }, [runs])
  useWhenVisible(seen)
  return (
    <Page title="Runs">
      <div className="grid grid-cols-1 gap-6">
        <ErrorNote error={error ?? list.error} />
        {runs?.map(run => <RunCard key={run.id} run={run} />)}
        {runs && list.data && (
          <>
            <SpecSection title="Ready to run" kind="run" specs={list.data.specs} active={active} limits={list.data} />
            <SpecSection title="Needs issues" kind="issues" specs={list.data.unplanned} active={active} limits={list.data} />
            {!list.data.specs.length && !list.data.unplanned.length && <Empty>No open specs. Write one with /to-spec and merge it.</Empty>}
          </>
        )}
      </div>
    </Page>
  )
}

function SpecSection({ title, kind, specs, active, limits }: { title: string; kind: Run["kind"]; specs: SpecRef[]; active: Run[]; limits: SpecList }) {
  const idle = specs.filter(s => !active.some(r => r.repo === s.repo && r.slug === s.slug))
  if (!idle.length) return null
  // The runner builds one spec per repo, and writes the issues of one spec.
  const busy = (spec: SpecRef) => active.some(r => r.kind === kind && (kind === "issues" || r.repo === spec.repo))
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      <div className="grid grid-cols-1 gap-2.5">
        {idle.map(spec => <SpecCard key={`${spec.repo}/${spec.slug}`} spec={spec} kind={kind} busy={busy(spec)} limits={limits} />)}
      </div>
    </section>
  )
}

function RunCard({ run }: { run: Run }) {
  const now = useNow()
  const [stopping, setStopping] = useState(false)
  const [shown, setShown] = useState<string | null>(null)
  const done = run.issues.filter(i => i.state === "done").length
  const writing = run.kind === "issues"
  const [label, tone] = run.outcome ? OUTCOMES[run.outcome] : ([run.stopping ? "Stopping" : writing ? "Writing issues" : "Running", "brand"] as const)
  const issue = run.issues.find(i => i.id === shown)
  return (
    <article className="rounded-lg border border-line bg-card p-4 shadow-card">
      <div className="flex items-start gap-2.5">
        <h2 className="min-w-0 flex-1 font-semibold break-words text-strong">{run.title}</h2>
        <Badge tone={tone}>{label}</Badge>
      </div>
      {/* The line below says the same in words. */}
      {!writing && (
        <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-wash-strong">
          <div style={{ width: `${(100 * done) / (run.issues.length || 1)}%` }} className="h-full rounded-full bg-brand" />
        </div>
      )}
      <p className="mt-1 text-sm text-dim tabular-nums">
        {!writing && `${done} of ${run.issues.length} done · `}
        {writing && run.outcome === "finished" && `${run.issues.length} issues written · `}
        {duration((run.endedAt ?? now) - run.startedAt)} · about {dollars(run.cost)} of {dollars(run.maxCost)}
      </p>
      {run.reason && <p className="mt-3 max-h-60 overflow-y-auto rounded-md bg-subtle p-3 text-sm break-words whitespace-pre-wrap">{run.reason}</p>}
      <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
        {run.prUrl && (
          <a href={run.prUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-sm font-semibold text-brand-text underline underline-offset-3">
            <GitPullRequest className="size-4" />
            Pull request
          </a>
        )}
        {!run.endedAt && (
          <Button size="sm" variant="danger" disabled={run.stopping} onClick={() => setStopping(true)}>
            <Square className="size-3.5" />
            Stop
          </Button>
        )}
      </div>
      {run.activity.length > 0 && (
        <div role="log" aria-label="Activity" className="mt-3 overflow-hidden rounded-md bg-subtle p-3 font-mono text-xs text-dim">
          {run.activity.map((line, i) => <div key={i} className="truncate">{line}</div>)}
        </div>
      )}
      <ul className="mt-3 border-t border-line pt-1.5 empty:hidden">
        {run.issues.map(i => (
          <li key={i.id}>
            <Pressable onClick={() => setShown(i.id)} className="flex min-h-10 w-full items-center gap-2.5 rounded-md px-1 py-1.5 text-sm hover:bg-wash">
              <IssueIcon issue={i} live={!run.endedAt} />
              <span className={`min-w-0 flex-1 break-words ${i.state === "done" ? "text-dim" : "text-strong"}`}>{i.title}</span>
              {i.state !== "done" && i.attempts.length > 0 && <Badge tone="danger">{i.attempts.length} failed</Badge>}
            </Pressable>
          </li>
        ))}
      </ul>
      <Sheet open={Boolean(issue)} onOpenChange={open => !open && setShown(null)} title={issue?.title ?? ""} wide>
        {issue && <IssueDetail key={issue.id} run={run} issue={issue} onDone={() => setShown(null)} />}
      </Sheet>
      <Sheet open={stopping} onOpenChange={setStopping} title="Stop this run?">
        <StopForm run={run} onDone={() => setStopping(false)} />
      </Sheet>
    </article>
  )
}

function IssueIcon({ issue, live }: { issue: Issue; live: boolean }) {
  if (issue.state === "done") return <CircleCheck aria-label="Done" className="size-4 shrink-0 text-success" />
  if (issue.state === "claimed") return <CircleDot aria-label="In progress" className={`size-4 shrink-0 text-brand-text ${live ? "animate-pulse" : ""}`} />
  return <Circle aria-label="Open" className="size-4 shrink-0 text-faint" />
}

function StopForm({ run, onDone }: { run: Run; onDone: () => void }) {
  const client = useQueryClient()
  const stop = useMutation({
    mutationFn: () => api.stopSpec(run.id),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: keys.runs })
      onDone()
    },
  })
  return (
    <div className="grid gap-3 pt-1">
      <p className="text-sm">
        {run.kind === "issues" ? "The issues written so far are not kept." : "The issue in progress starts over in the next run. Finished issues are kept."}
      </p>
      <ErrorNote error={stop.error} />
      <Button variant="danger" disabled={stop.isPending} onClick={() => stop.mutate()}>Stop</Button>
    </div>
  )
}

function IssueDetail({ run, issue, onDone }: { run: Run; issue: Issue; onDone: () => void }) {
  const client = useQueryClient()
  const [text, setText] = useState("")
  const send = useMutation({
    mutationFn: () => api.commentSpec({ id: run.id, issueId: issue.id, text: text.trim() }),
    onSuccess: () => {
      // After a run, a comment is a new commit, and starting names the commit.
      void client.invalidateQueries({ queryKey: keys.specs })
      onDone()
    },
  })
  return (
    <div className="grid gap-4 pt-1 text-sm">
      {issue.outcome && <p className="break-words">{issue.outcome}</p>}
      {issue.attempts.map((a, i) => (
        <div key={i} className="rounded-md bg-subtle p-3">
          <p className="font-semibold text-danger first-letter:uppercase">{a.reason}</p>
          {a.detail && <p className="mt-1 break-words text-dim">{a.detail}</p>}
        </div>
      ))}
      {(issue.state !== "done" || !run.endedAt) && (
        <form
          className="grid gap-3"
          onSubmit={e => {
            e.preventDefault()
            send.mutate()
          }}
        >
          <Textarea rows={4} aria-label="Comment" placeholder="Add a comment for the agent" maxLength={8000} value={text} onChange={e => setText(e.target.value)} />
          <ErrorNote error={send.error} />
          <Button type="submit" variant="primary" disabled={!text.trim() || send.isPending}>Comment</Button>
        </form>
      )}
    </div>
  )
}

function SpecCard({ spec, kind, busy, limits }: { spec: SpecRef; kind: Run["kind"]; busy: boolean; limits: SpecList }) {
  const now = useNow()
  const [starting, setStarting] = useState(false)
  return (
    <article className="flex items-center gap-3 rounded-lg border border-line bg-card p-4 shadow-card">
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold break-words text-strong">{spec.title}</h3>
        <p className="text-sm break-words text-dim">
          {spec.repo.split("/")[1]}
          {kind === "run" && ` · ${spec.done} of ${spec.total} done · ${timeAgo(spec.updatedAt, now)}`}
        </p>
      </div>
      <Button size="sm" disabled={busy} onClick={() => setStarting(true)}>
        {kind === "run" ? <Play className="size-3.5" /> : <ListPlus className="size-3.5" />}
        {kind === "run" ? "Start" : "Write issues"}
      </Button>
      <Sheet open={starting} onOpenChange={setStarting} title={spec.title}>
        <StartForm spec={spec} kind={kind} limits={limits} onDone={() => setStarting(false)} />
      </Sheet>
    </article>
  )
}

function StartForm({ spec, kind, limits, onDone }: { spec: SpecRef; kind: Run["kind"]; limits: SpecList; onDone: () => void }) {
  const client = useQueryClient()
  const [cap, setCap] = useState(String(kind === "run" ? limits.defaultCost : limits.issuesCost))
  const [note, setNote] = useState("")
  // The list refreshes while the sheet is open, so start the commit that the sheet opened with.
  const [{ repo, slug, sha }] = useState(spec)
  const start = useMutation({
    mutationFn: () => {
      const body = { repo, slug, sha, maxCost: Number(cap) }
      return kind === "run" ? api.startSpec(body) : api.writeIssues({ ...body, note: note.trim() })
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: keys.runs })
      onDone()
    },
    onError: () => void client.invalidateQueries({ queryKey: keys.specs }),
  })
  return (
    <form
      className="grid gap-3 pt-1"
      onSubmit={e => {
        e.preventDefault()
        start.mutate()
      }}
    >
      <a
        href={`https://github.com/${repo}/tree/${sha}/specs/${slug}`}
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-1.5 text-sm text-brand-text underline underline-offset-3"
      >
        {slug} at {sha.slice(0, 7)}
        <ExternalLink className="size-3.5" />
      </a>
      <div className="grid gap-1.5">
        <label htmlFor="run-cap" className="text-compact font-semibold text-dim">Spending cap, in estimated dollars</label>
        <Input id="run-cap" type="number" inputMode="decimal" required min={1} max={limits.maxCost} step="any" value={cap} onChange={e => setCap(e.target.value)} />
      </div>
      {kind === "issues" && <Textarea rows={3} aria-label="Note" placeholder="Add a note or an answer for Claude" maxLength={8000} value={note} onChange={e => setNote(e.target.value)} />}
      <ErrorNote error={start.error} />
      <Button type="submit" variant="primary" disabled={start.isPending}>{start.isPending ? "Starting" : kind === "run" ? "Start run" : "Write issues"}</Button>
    </form>
  )
}
