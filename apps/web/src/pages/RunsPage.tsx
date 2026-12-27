import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { Issue, MergedSpec, Outcome, Run, SpecList, SpecRef } from "@thc/runner/types"
import { Badge, Button, Checkbox, Input, Pressable, Sheet, Textarea, type Tone } from "@thc/ui"
import { Archive, ArrowLeft, Circle, CircleCheck, CircleDot, ExternalLink, ListChecks, ListPlus, MessageCircle, Pencil, Play, Square, X } from "lucide-react"
import { type ReactNode, useCallback, useEffect, useState } from "react"
import { Empty, ErrorNote, Page, SectionTitle } from "../components/Bits"
import { Markdown } from "../components/Markdown"
import { api } from "../lib/api"
import { keys, timeAgo, useNow, useWhenVisible } from "../lib/hooks"
import { closeNotifications } from "../lib/push"

const OUTCOMES: Record<Outcome, [string, Tone]> = {
  finished: ["Finished", "success"],
  stopped: ["Stopped", "neutral"],
  cost_cap: ["Cap reached", "warning"],
  stuck: ["Stuck", "danger"],
  interrupted: ["Interrupted", "warning"],
  question: ["Needs an answer", "need"],
}

const dollars = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" })

function duration(seconds: number): string {
  const minutes = Math.max(0, Math.floor(seconds / 60))
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

/** Spec titles read "Name: what it covers". Other specs' cards show only the name. */
const names = (titles: string[]) => titles.map(title => title.split(":")[0]).join(", ")

const CARD = "rounded-lg border border-line bg-card p-4 shadow-card"
const LINK = "text-sm font-medium text-brand-text underline underline-offset-3"

export function RunsPage() {
  // The runner sends no events, so the page asks again.
  const { data: runs, error } = useQuery({ queryKey: keys.runs, queryFn: api.specRuns, refetchInterval: 5000 })
  const { data: list, error: listError } = useQuery({ queryKey: keys.specs, queryFn: api.specs, refetchInterval: 60_000 })
  const active = runs?.filter(r => !r.endedAt) ?? []
  const blocked = [...(list?.specs ?? []), ...(list?.unplanned ?? [])].filter(s => s.waitsFor.length)
  const ended = runs?.filter(r => r.endedAt && !blocked.some(s => s.repo === r.repo && s.slug === r.slug)) ?? []
  const blocks = ({ repo, title }: { repo: string; title: string }) => blocked.filter(s => s.repo === repo && s.waitsFor.includes(title)).map(s => s.title)
  const activeIds = active.map(r => r.id).join()
  const client = useQueryClient()
  // A run that ends can move its spec to the other list.
  useEffect(() => void client.invalidateQueries({ queryKey: keys.specs }), [client, activeIds])
  const seen = useCallback(() => {
    if (runs?.length) void closeNotifications(n => n.url === "/runs").catch(err => console.warn("close notifications failed", err))
  }, [runs])
  useWhenVisible(seen)

  // The runner builds one spec per repo, and writes the issues of one spec.
  const isBusy = (kind: Run["kind"], repo: string) => active.some(r => r.kind === kind && (kind === "issues" || r.repo === repo))
  const card = (kind: Run["kind"]) => (spec: SpecRef) => ({
    spec,
    kind,
    busy: isBusy(kind, spec.repo),
  })
  const idle = [...(list?.specs.map(card("run")) ?? []), ...(list?.unplanned.map(card("issues")) ?? [])].filter(
    // The card of a run that did not finish has the way to go on.
    ({ spec }) => ![...active, ...ended.filter(r => r.outcome !== "finished")].some(r => r.repo === spec.repo && r.slug === spec.slug),
  )
  const groups: [string, typeof idle][] = [
    ["Ready to run", idle.filter(c => c.kind === "run" && !c.spec.waitsFor.length)],
    ["Needs issues", idle.filter(c => c.kind === "issues" && !c.spec.waitsFor.length)],
    // A spec that comes later has more blockers, so this is the order to build them in.
    ["Blocked", idle.filter(c => c.spec.waitsFor.length).sort((a, b) => a.spec.waitsFor.length - b.spec.waitsFor.length)],
  ]
  return (
    <Page title="Runs">
      <div className="grid grid-cols-1 gap-6">
        <ErrorNote error={error ?? listError} />
        <Section title="In progress">{active.map(run => <RunCard key={run.id} run={run} blocks={blocks(run)} />)}</Section>
        <Section title="Recent">
          {ended.map(run => (
            <RunCard key={run.id} run={run} blocks={blocks(run)}>
              <NextSteps run={run} list={list} isBusy={isBusy} />
            </RunCard>
          ))}
        </Section>
        {runs && list && (
          <>
            {groups.map(([title, cards]) => (
              <Section key={title} title={title}>
                {cards.map(c => <SpecCard key={`${c.spec.repo}/${c.spec.slug}`} {...c} blocks={blocks(c.spec)} limits={list} />)}
              </Section>
            ))}
            {list.merged.map(m => <MergedSpecs key={m.repo} {...m} />)}
            {!runs.length && !idle.length && !list.merged.length && <Empty>No open specs. Write one with /to-spec and merge it.</Empty>}
          </>
        )}
      </div>
    </Page>
  )
}

const SpecKey = ({ repo, slug }: { repo: string; slug: string }) => (
  <p className="mt-1 text-sm break-words text-dim">
    {repo.split("/")[1]} · <span className="font-mono text-compact">{slug}</span>
  </p>
)

function Section({ title, children }: { title: string; children: ReactNode[] }) {
  if (!children.length) return null
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      <div className="grid grid-cols-1 gap-2.5">{children}</div>
    </section>
  )
}

function RunCard({ run, blocks, children }: { run: Run; blocks: string[]; children?: ReactNode }) {
  const now = useNow()
  const [stopping, setStopping] = useState(false)
  const [open, setOpen] = useState(false)
  const done = run.issues.filter(i => i.state === "done").length
  const writing = run.kind === "issues"
  const [label, tone] = run.outcome ? OUTCOMES[run.outcome] : ([run.stopping ? "Stopping" : run.issueId ? "Rewriting issue" : writing ? "Writing issues" : "Running", "brand"] as const)
  const claimed = run.endedAt ? null : run.issues.find(i => i.state === "claimed")
  return (
    <article className={CARD}>
      <div className="flex items-start gap-2.5">
        <h3 className="min-w-0 flex-1 font-semibold break-words text-strong">{run.title}</h3>
        <Badge tone={tone}>{label}</Badge>
      </div>
      <SpecKey repo={run.repo} slug={run.slug} />
      <p className="text-sm text-dim tabular-nums">
        {!writing && `${done} of ${run.issues.length} issues done · `}
        {writing && run.outcome === "finished" && `${run.issueId ? "Issue rewritten" : `${run.issues.length} issues written`} · `}
        {duration((run.endedAt ?? now) - run.startedAt)} · {dollars(run.cost)} of {dollars(run.maxCost)} cap
      </p>
      {blocks.length > 0 && <p className="text-sm break-words text-dim">Blocks {names(blocks)}</p>}
      {claimed && <p className="truncate text-sm text-dim">Now: {claimed.title}</p>}
      {/* The line above says the same in words. */}
      {!writing && !run.endedAt && (
        <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-raised">
          <div style={{ width: `${(100 * done) / (run.issues.length || 1)}%` }} className="h-full rounded-full bg-brand" />
        </div>
      )}
      {run.reason && <p className={`mt-3 text-sm break-words whitespace-pre-wrap text-dim ${run.issues.length ? "line-clamp-6" : ""}`}>{run.reason}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2 empty:hidden">
        {children}
        {(run.issues.length > 0 || run.activity.length > 0) && (
          <Button size="sm" onClick={() => setOpen(true)}>
            <ListChecks className="size-3.5" />
            Details
          </Button>
        )}
        {!run.endedAt && (
          <Button size="sm" variant="ghost" disabled={run.stopping} onClick={() => setStopping(true)}>
            <Square className="size-3.5" />
            Stop
          </Button>
        )}
        {run.prUrl && <a href={run.prUrl} target="_blank" rel="noreferrer" className={`px-2 ${LINK}`}>Pull request</a>}
      </div>
      <RunDetails run={run} open={open} onOpenChange={setOpen} />
      <Sheet open={stopping} onOpenChange={setStopping} title="Stop this run?">
        <StopForm run={run} onDone={() => setStopping(false)} />
      </Sheet>
    </article>
  )
}

/** What the user can do about a run that ended. */
function NextSteps({ run, list, isBusy }: { run: Run; list: SpecList | undefined; isBusy: (kind: Run["kind"], repo: string) => boolean }) {
  const client = useQueryClient()
  const [starting, setStarting] = useState<{ kind: Run["kind"]; issue?: Issue } | null>(null)
  const dismiss = useMutation({ mutationFn: () => api.dismissRun(run.id), onSettled: () => client.invalidateQueries({ queryKey: keys.runs }) })
  const spec = run.outcome === "finished" ? undefined : [...(list?.specs ?? []), ...(list?.unplanned ?? [])].find(s => s.repo === run.repo && s.slug === run.slug)
  const open = run.issues.filter(i => i.state !== "done")
  const stuckOn = run.kind === "run" && run.outcome === "stuck" ? (open.find(i => i.state === "claimed") ?? open.find(i => i.attempts.length > 0)) : undefined
  const asked = run.outcome === "question"
  return (
    <>
      {spec && run.kind === "run" && (
        <Button size="sm" disabled={isBusy("run", run.repo)} onClick={() => setStarting({ kind: "run" })}>
          <Play className="size-3.5" />
          Resume
        </Button>
      )}
      {spec && stuckOn && (
        <Button size="sm" disabled={isBusy("issues", run.repo)} onClick={() => setStarting({ kind: "issues", issue: stuckOn })}>
          <Pencil className="size-3.5" />
          Rewrite issue
        </Button>
      )}
      {spec && run.kind === "issues" && (
        <Button size="sm" variant={asked ? "primary" : "outline"} disabled={isBusy("issues", run.repo)} onClick={() => setStarting({ kind: "issues" })}>
          {asked ? <MessageCircle className="size-3.5" /> : <ListPlus className="size-3.5" />}
          {asked ? "Answer" : "Try again"}
        </Button>
      )}
      <Button size="sm" variant="ghost" className="order-last" disabled={dismiss.isPending} onClick={() => dismiss.mutate()}>
        <X className="size-3.5" />
        Dismiss
      </Button>
      {dismiss.error && <ErrorNote error={dismiss.error} />}
      {spec && list && (
        <Sheet open={Boolean(starting)} onOpenChange={next => !next && setStarting(null)} title={starting?.issue?.title ?? run.title} wide={asked}>
          {starting && (
            <StartForm spec={spec} kind={starting.kind} issueId={starting.issue?.id ?? run.issueId} asked={asked ? run : undefined} limits={list} onDone={() => setStarting(null)} />
          )}
        </Sheet>
      )}
    </>
  )
}

/** The issues of a run. One that is tapped takes the place of the list. */
function RunDetails({ run, open, onOpenChange }: { run: Run; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [shown, setShown] = useState<string | null>(null)
  const issue = run.issues.find(i => i.id === shown)
  const back = () => setShown(null)
  return (
    <Sheet
      open={open}
      onOpenChange={next => {
        if (next) back()
        onOpenChange(next)
      }}
      title={issue?.title ?? run.title}
      wide
      aside={issue && <Button size="icon" variant="ghost" aria-label="All issues" onClick={back}><ArrowLeft className="size-4" /></Button>}
    >
      {issue ? (
        <IssueDetail key={issue.id} run={run} issue={issue} onDone={back} />
      ) : (
        <div className="grid grid-cols-1 gap-4 pt-1">
          {run.reason && <p className="text-sm break-words whitespace-pre-wrap">{run.reason}</p>}
          {run.issues.length > 0 && (
            <ul className="divide-y divide-line rounded-lg border border-line bg-card">
              {run.issues.map(i => (
                <li key={i.id} className="group">
                  <Pressable onClick={() => setShown(i.id)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-sm group-first:rounded-t-lg group-last:rounded-b-lg hover:bg-wash">
                    <IssueIcon issue={i} live={!run.endedAt} />
                    <span className={`min-w-0 flex-1 break-words ${i.state === "done" ? "text-dim" : "font-medium text-strong"}`}>{i.title}</span>
                    {i.state !== "done" && i.attempts.length > 0 && <Badge tone="danger">{i.attempts.length} failed {i.attempts.length === 1 ? "attempt" : "attempts"}</Badge>}
                  </Pressable>
                </li>
              ))}
            </ul>
          )}
          {run.activity.length > 0 && (
            <section>
              <SectionTitle>Activity</SectionTitle>
              <div role="log" aria-label="Activity" className="overflow-hidden rounded-md bg-subtle p-3 font-mono text-xs text-dim">
                {run.activity.map((line, i) => <div key={i} className="truncate">{line}</div>)}
              </div>
            </section>
          )}
        </div>
      )}
    </Sheet>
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
          <Textarea rows={4} aria-label="Comment" placeholder="Add a comment for Claude" maxLength={8000} value={text} onChange={e => setText(e.target.value)} />
          <ErrorNote error={send.error} />
          <Button type="submit" variant="primary" disabled={!text.trim() || send.isPending}>Comment</Button>
        </form>
      )}
    </div>
  )
}

function SpecCard({ spec, kind, busy, blocks, limits }: { spec: SpecRef; kind: Run["kind"]; busy: boolean; blocks: string[]; limits: SpecList }) {
  const now = useNow()
  const [starting, setStarting] = useState(false)
  return (
    <article className={CARD}>
      <h3 className="font-semibold break-words text-strong">{spec.title}</h3>
      <SpecKey repo={spec.repo} slug={spec.slug} />
      {kind === "run" && <p className="text-sm text-dim">{spec.done} of {spec.total} issues done · {timeAgo(spec.updatedAt, now)}</p>}
      {spec.waitsFor.length > 0 && <p className="text-sm break-words text-warning">Blocked by {names(spec.waitsFor)}</p>}
      {blocks.length > 0 && <p className="text-sm break-words text-dim">Blocks {names(blocks)}</p>}
      {!spec.waitsFor.length && (
        <Button size="sm" className="mt-3" disabled={busy} onClick={() => setStarting(true)}>
          {kind === "run" ? <Play className="size-3.5" /> : <ListPlus className="size-3.5" />}
          {kind === "run" ? "Start" : "Write issues"}
        </Button>
      )}
      <Sheet open={starting} onOpenChange={setStarting} title={spec.title}>
        <StartForm spec={spec} kind={kind} limits={limits} onDone={() => setStarting(false)} />
      </Sheet>
    </article>
  )
}

function MergedSpecs({ repo, prUrl, specs }: SpecList["merged"][number]) {
  const [archiving, setArchiving] = useState(false)
  return (
    <section>
      <SectionTitle>Merged in {repo.split("/")[1]}</SectionTitle>
      <ul className="divide-y divide-line rounded-lg border border-line bg-card shadow-card">
        {specs.map(s => (
          <li key={s.slug} className="px-3.5 py-2.5 text-sm break-words">
            <span className="font-medium text-strong">{s.title}</span>
            <span className="block font-mono text-compact text-dim">{s.slug}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2.5">
        {prUrl ? (
          <a href={prUrl} target="_blank" rel="noreferrer" className={LINK}>View archive pull request</a>
        ) : (
          <Button size="sm" onClick={() => setArchiving(true)}>
            <Archive className="size-3.5" />
            Archive
          </Button>
        )}
      </div>
      <Sheet open={archiving} onOpenChange={setArchiving} title="Archive merged specs">
        <ArchiveForm repo={repo} specs={specs} onDone={() => setArchiving(false)} />
      </Sheet>
    </section>
  )
}

function ArchiveForm({ repo, specs, onDone }: { repo: string; specs: MergedSpec[]; onDone: () => void }) {
  const client = useQueryClient()
  const [kept, setKept] = useState<string[]>([])
  const slugs = specs.map(s => s.slug).filter(slug => !kept.includes(slug))
  const refresh = () => client.invalidateQueries({ queryKey: keys.specs })
  const archive = useMutation({
    mutationFn: () => api.archiveSpecs({ repo, slugs }),
    onSuccess: async () => {
      await refresh()
      onDone()
    },
    onError: () => void refresh(),
  })
  return (
    <form
      className="grid gap-3 pt-1"
      onSubmit={e => {
        e.preventDefault()
        archive.mutate()
      }}
    >
      {specs.map(({ slug, title, open }) => (
        <label key={slug} className="flex cursor-pointer items-start gap-3 text-sm">
          <Checkbox checked={!kept.includes(slug)} onChange={e => setKept(e.target.checked ? kept.filter(k => k !== slug) : [...kept, slug])} />
          <span className="min-w-0 break-words text-strong">
            {title}
            {open.length > 0 && <span className="block text-dim">Also marks {open.map(title => `"${title}"`).join(", ")} as done</span>}
          </span>
        </label>
      ))}
      <ErrorNote error={archive.error} />
      <Button type="submit" variant="primary" disabled={!slugs.length || archive.isPending}>{archive.isPending ? "Opening pull request" : "Open pull request"}</Button>
    </form>
  )
}

/** `asked` is the run that ended with a question. `issueId` names the issue to rewrite. */
function StartForm({ spec, kind, issueId, asked, limits, onDone }: { spec: SpecRef; kind: Run["kind"]; issueId?: string; asked?: Run; limits: SpecList; onDone: () => void }) {
  const client = useQueryClient()
  const [cap, setCap] = useState(String(kind === "run" ? limits.defaultCost : limits.issuesCost))
  const [note, setNote] = useState("")
  // The list refreshes while the sheet is open, so start the commit that the sheet opened with.
  const [{ repo, slug, sha }] = useState(spec)
  const start = useMutation({
    mutationFn: () => {
      const body = { repo, slug, sha, maxCost: Number(cap) }
      return kind === "run" ? api.startSpec(body) : api.writeIssues({ ...body, note: note.trim(), issueId })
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
        View spec
        <ExternalLink className="size-3.5" />
      </a>
      {asked && (
        <div className="grid gap-3 text-sm">
          {asked.explanation && <Markdown text={asked.explanation} />}
          <p className="font-semibold break-words text-strong">{asked.reason}</p>
        </div>
      )}
      <div className="grid gap-1.5">
        <label htmlFor="run-cap" className="text-compact font-semibold text-dim">Spending cap ($)</label>
        <Input id="run-cap" type="number" inputMode="decimal" required min={1} max={limits.maxCost} step="any" value={cap} onChange={e => setCap(e.target.value)} />
      </div>
      {kind === "issues" && <Textarea rows={3} required={Boolean(asked)} aria-label={asked ? "Answer" : "Note"} placeholder={asked ? "Your answer" : "Add a note for Claude"} maxLength={8000} value={note} onChange={e => setNote(e.target.value)} />}
      <ErrorNote error={start.error} />
      <Button type="submit" variant="primary" disabled={start.isPending}>{start.isPending ? "Starting" : kind === "run" ? "Start run" : asked ? "Send answer" : issueId ? "Rewrite issue" : "Write issues"}</Button>
    </form>
  )
}
