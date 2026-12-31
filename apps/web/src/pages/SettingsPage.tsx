import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button, Pressable, Sheet, Textarea, THEMES, type ThemeId } from "@thc/ui"
import { Check, ChevronRight, CirclePlay, FlaskConical } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"
import { ErrorNote, Page, SectionTitle } from "../components/Bits"
import { api } from "../lib/api"
import { useBootstrap } from "../lib/hooks"
import { disablePush, enablePush, pushState } from "../lib/push"

const DEMOS = [
  { to: "/demo", label: "Dev demo", icon: FlaskConical },
  { to: "/demo/live", label: "Live demo", icon: CirclePlay },
]

export function SettingsPage({ theme, onTheme }: { theme: ThemeId; onTheme: (theme: ThemeId) => void }) {
  const feedback = useBootstrap().data?.feedback
  return (
    <Page title="Settings">
      <div className="grid gap-7">
        <section>
          <SectionTitle>Theme</SectionTitle>
          <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Theme">
            {THEMES.map(t => (
              <Pressable
                key={t.id}
                role="radio"
                aria-checked={t.id === theme}
                data-theme={t.id}
                onClick={() => onTheme(t.id)}
                className={`flex items-center gap-3 rounded-lg border bg-bg px-4 py-3.5 ${t.id === theme ? "border-brand" : "border-line"}`}
              >
                <span className="flex">
                  <span className="size-5 rounded-full bg-brand" />
                  <span className="-ml-1.5 size-5 rounded-full border border-line-strong bg-card" />
                </span>
                <span className="flex-1 text-sm font-semibold text-strong">{t.label}</span>
                {t.id === theme && <Check className="size-4 text-brand-text" />}
              </Pressable>
            ))}
          </div>
        </section>
        <Notifications />
        {feedback && <Feedback />}
        <section>
          <SectionTitle>Developer</SectionTitle>
          <div className="grid gap-2.5">
            {DEMOS.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="flex items-center gap-3 rounded-lg border border-line bg-bg px-4 py-3.5 text-sm font-semibold text-strong transition-colors hover:bg-wash focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <Icon className="size-4 text-dim" />
                <span className="flex-1">{label}</span>
                <ChevronRight className="size-4 text-dim" />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </Page>
  )
}

const REASON = {
  unsupported: window.isSecureContext ? "Add THC to your Home Screen first, then open it from there." : "Notifications need HTTPS.",
  blocked: "Blocked in this browser's site settings.",
}

function Notifications() {
  const client = useQueryClient()
  const boot = useBootstrap()
  const { data: state } = useQuery({ queryKey: ["push"], queryFn: pushState })
  const toggle = useMutation({
    mutationFn: () => (state === "on" ? disablePush() : enablePush(boot.data!.pushKey)),
    onSuccess: next => client.setQueryData(["push"], next),
  })
  const test = useMutation({ mutationFn: api.testPush })
  return (
    <section>
      <SectionTitle>Notifications on this device</SectionTitle>
      {state === "unsupported" || state === "blocked" ? (
        <p className="text-sm text-dim">{REASON[state]}</p>
      ) : (
        <div className="flex gap-2">
          <Button variant={state === "on" ? "outline" : "primary"} disabled={!state || !boot.data || toggle.isPending} onClick={() => toggle.mutate()}>
            {state === "on" ? "Turn off" : "Turn on"}
          </Button>
          {state === "on" && <Button variant="ghost" disabled={test.isPending} onClick={() => test.mutate()}>Send a test</Button>}
        </div>
      )}
      <div className="mt-3"><ErrorNote error={toggle.error ?? test.error} /></div>
    </section>
  )
}

function Feedback() {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const send = useMutation({
    mutationFn: () => api.sendFeedback(text),
    onSuccess: () => {
      setText("")
      setOpen(false)
    },
  })
  return (
    <section>
      <SectionTitle>Feedback</SectionTitle>
      <div className="flex items-center gap-3">
        <Button onClick={() => { send.reset(); setOpen(true) }}>Send feedback</Button>
        <span role="status" className="text-sm text-dim">{send.isSuccess && "Sent"}</span>
      </div>
      <Sheet open={open} onOpenChange={setOpen} title="Send feedback">
        <form
          className="grid gap-3 pt-1"
          onSubmit={e => {
            e.preventDefault()
            if (text.trim() && !send.isPending) send.mutate()
          }}
        >
          <Textarea autoFocus rows={5} maxLength={2000} aria-label="Feedback" placeholder="What failed, or what is missing?" value={text} onChange={e => setText(e.target.value)} />
          <ErrorNote error={send.error} />
          <Button type="submit" variant="primary" disabled={!text.trim() || send.isPending}>Send</Button>
        </form>
      </Sheet>
    </section>
  )
}
