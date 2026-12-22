import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Badge, Button, Input, Sheet, Textarea } from "@thc/ui"
import { Pause, Pencil, Play } from "lucide-react"
import { useState } from "react"
import { Empty, ErrorNote, Page } from "../components/Bits"
import { api, type Job, type JobPatch } from "../lib/api"
import { keys, useNow } from "../lib/hooks"
import { describeSchedule } from "../lib/schedule"

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })

export function JobsPage() {
  // Hermes sends no event when a job starts or ends.
  const { data: jobs, error } = useQuery({ queryKey: keys.jobs, queryFn: api.jobs, refetchInterval: 10_000 })
  return (
    <Page title="Jobs">
      <ErrorNote error={error} />
      <div className="grid grid-cols-1 gap-2.5">{jobs?.map(job => <JobCard key={job.id} job={job} />)}</div>
      {jobs?.length === 0 && <Empty>No jobs yet. Ask Hermes to schedule one.</Empty>}
    </Page>
  )
}

function JobCard({ job }: { job: Job }) {
  const client = useQueryClient()
  const now = useNow()
  const [editing, setEditing] = useState(false)
  const onSuccess = () => client.invalidateQueries({ queryKey: keys.jobs })
  const act = useMutation({ mutationFn: (action: "pause" | "resume" | "run") => api.jobAction(job.id, action), onSuccess })
  const next = job.nextRunAt && (Date.parse(job.nextRunAt) / 1000 <= now + 60 ? "Starts within a minute" : `Next: ${when(job.nextRunAt)}`)
  return (
    <article className="rounded-lg border border-line bg-card p-4 shadow-card">
      <div className="flex items-start gap-2.5">
        <h2 className="min-w-0 flex-1 font-semibold break-words text-strong">{job.name}</h2>
        {job.running && <Badge tone="brand">Running</Badge>}
        {job.status === "paused" && <Badge tone="warning">Paused</Badge>}
        {job.status === "finished" && <Badge>Finished</Badge>}
      </div>
      <p className="mt-1 text-sm text-dim">{describeSchedule(job.schedule)}</p>
      {job.status === "active" && !job.running && next && <p className="text-sm text-dim">{next}</p>}
      {job.lastRunAt && <p className="text-sm text-dim">Last: {when(job.lastRunAt)}</p>}
      {job.lastError && <div className="mt-3"><ErrorNote error={job.lastError} /></div>}
      {act.error && <div className="mt-3"><ErrorNote error={act.error} /></div>}
      {job.status !== "finished" && (
        <div className="mt-3 flex flex-wrap gap-2">
          {job.status === "paused" ? (
            <Button size="sm" disabled={act.isPending} onClick={() => act.mutate("resume")}>
              <Play className="size-3.5" />
              Resume
            </Button>
          ) : (
            <>
              {/* Hermes un-pauses a job that is run by hand, so only active jobs offer it. */}
              <Button size="sm" disabled={act.isPending || job.running} onClick={() => act.mutate("run")}>
                <Play className="size-3.5" />
                Run now
              </Button>
              <Button size="sm" variant="ghost" disabled={act.isPending} onClick={() => act.mutate("pause")}>
                <Pause className="size-3.5" />
                Pause
              </Button>
            </>
          )}
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            <Pencil className="size-3.5" />
            Edit
          </Button>
        </div>
      )}
      <Sheet open={editing} onOpenChange={setEditing} title="Edit job" wide>
        <JobForm job={job} onDone={() => setEditing(false)} onSaved={onSuccess} />
      </Sheet>
    </article>
  )
}

function JobForm({ job, onDone, onSaved }: { job: Job; onDone: () => void; onSaved: () => Promise<void> }) {
  // The list refreshes while the sheet is open, so compare with the job as it was opened.
  const [{ name, schedule, prompt }] = useState(job)
  const [draft, setDraft] = useState({ name, schedule, prompt })
  const save = useMutation({
    mutationFn: (patch: JobPatch) => api.updateJob(job.id, patch),
    onSuccess: async () => {
      await onSaved()
      onDone()
    },
  })
  const label = "text-compact font-semibold text-dim"
  return (
    <form
      className="grid gap-3 pt-1"
      onSubmit={e => {
        e.preventDefault()
        // Sending an unchanged schedule would restart its timer.
        const patch: JobPatch = {}
        if (draft.name.trim() !== name) patch.name = draft.name.trim()
        if (draft.schedule.trim() !== schedule) patch.schedule = draft.schedule.trim()
        if (draft.prompt !== prompt) patch.prompt = draft.prompt
        if (Object.keys(patch).length) save.mutate(patch)
        else onDone()
      }}
    >
      <div className="grid gap-1.5">
        <label htmlFor="job-name" className={label}>Name</label>
        <Input id="job-name" required maxLength={200} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="job-schedule" className={label}>Schedule</label>
        <Input id="job-schedule" required maxLength={200} placeholder="every 2h, weekdays at 9am, or 30 7 * * *" value={draft.schedule} onChange={e => setDraft({ ...draft, schedule: e.target.value })} />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="job-prompt" className={label}>Prompt</label>
        <Textarea id="job-prompt" rows={10} maxLength={5000} value={draft.prompt} onChange={e => setDraft({ ...draft, prompt: e.target.value })} />
      </div>
      <ErrorNote error={save.error} />
      <Button type="submit" variant="primary" disabled={save.isPending}>Save</Button>
    </form>
  )
}
