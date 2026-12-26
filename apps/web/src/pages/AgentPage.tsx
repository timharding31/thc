import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { SLOTS, WARDROBE, type Look, type Slot } from "@thc/gen-ui/look"
import { Button, Input, Pressable, Sheet, Textarea } from "@thc/ui"
import { Ban, ChevronLeft, Dices } from "lucide-react"
import { useRef, useState, type PointerEvent, type ReactNode } from "react"
import { useNavigate } from "react-router"
import { ErrorNote, Page, SectionTitle } from "../components/Bits"
import { Cat, DRAWINGS, type Mood } from "../components/cat/Cat"
import type { Drawing } from "../components/cat/parts"
import { COSTUMES } from "../components/cat/costumes"
import { accent } from "../lib/accent"
import { api, type PersonaEdit } from "../lib/api"
import { keys, useBootstrap, useStored } from "../lib/hooks"

const SWATCHES = ["#2f62d9", "#3f93d6", "#1f8a8a", "#2fae80", "#2f6b48", "#eab13f", "#d9702b", "#f0705a", "#c93636", "#8a1f45", "#e0599b", "#6d3bd1", "#454a57", "#fbfaf7"]
/** `view` is the part of the cat that shows the slot on a tile. */
const TABS: Record<Slot, { label: string; view: string }> = {
  headwear: { label: "Hats", view: "36 0 328 328" },
  eyewear: { label: "Eyes", view: "90 70 220 220" },
  neckwear: { label: "Neck", view: "90 190 220 220" },
  clothing: { label: "Clothes", view: "20 40 360 360" },
  prop: { label: "Work", view: "10 20 380 380" },
}
const MOODS: { mood: Mood; label: string }[] = [
  { mood: "portrait", label: "Awake" },
  { mood: "working", label: "Working" },
  { mood: "needs", label: "Needs you" },
  { mood: "idle", label: "Napping" },
]

const pick = <T,>(from: readonly T[]) => from[Math.floor(Math.random() * from.length)]
const wear = (look: Look, slot: Slot, item: string | undefined, tint?: string) => ({ ...look, [slot]: item && { item, tint } }) as Look
/** A random look. He goes without about a third of the items, but always has something to do. */
const shuffled = () =>
  SLOTS.reduce((look, slot) => wear(look, slot, slot === "prop" || Math.random() > 0.35 ? pick<string>(WARDROBE[slot]) : undefined), { color: pick(SWATCHES) } as Look)

const lines = (text: string) => text.split("\n").map(l => l.trim()).filter(Boolean)

export function AgentPage({ id }: { id: string }) {
  const boot = useBootstrap()
  // Never from the cache, because saving an old copy would undo an edit from another device.
  const saved = useQuery({ queryKey: keys.persona(id), queryFn: () => api.persona(id), enabled: id !== "new", gcTime: 0, refetchOnWindowFocus: false })
  if (id !== "new") return saved.data ? <Editor id={id} initial={saved.data} /> : <Page title="Agent"><ErrorNote error={saved.error} /></Page>
  if (!boot.data) return <Page title="New agent"><ErrorNote error={boot.error} /></Page>
  const taken = boot.data.personas.map(p => p.look.color)
  const { look } = COSTUMES.find(c => !taken.includes(c.look.color)) ?? COSTUMES[0]
  return <Editor id={null} initial={{ name: "", role: "", look, systemPrompt: "", defaultAssumptions: [], starters: [] }} />
}

function Editor({ id, initial }: { id: string | null; initial: PersonaEdit }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const boot = useBootstrap()
  const [, setPersonaId] = useStored("thc.persona", "")
  const [look, setLook] = useState(initial.look)
  const [tab, setTab] = useState<Slot | "costumes">(id ? "headwear" : "costumes")
  const [mood, setMood] = useState<Mood>("portrait")
  const [deleting, setDeleting] = useState(false)
  const done = async (selected: string) => {
    await client.invalidateQueries({ queryKey: keys.bootstrap })
    setPersonaId(selected)
    void navigate("/")
  }
  const save = useMutation({
    mutationFn: async (edit: PersonaEdit) => (id ? (await api.updatePersona(id, edit), id) : (await api.createPersona(edit)).id),
    onSuccess: done,
  })
  const remove = useMutation({ mutationFn: () => api.deletePersona(id!), onSuccess: () => done("") })

  const slot = tab === "costumes" ? null : tab
  const worn = slot && look[slot]
  const drawings: Record<string, Drawing> = slot ? DRAWINGS[slot] : {}
  const openTab = (next: Slot | "costumes") => {
    setTab(next)
    setMood(next === "prop" ? "working" : "portrait")
  }
  return (
    <Page
      title={id ? initial.name : "New agent"}
      actions={
        <>
          <Button size="icon" variant="ghost" aria-label="Back" className="order-first" onClick={() => void navigate("/")}><ChevronLeft className="size-5" /></Button>
          <Button type="submit" form="agent" variant="primary" disabled={save.isPending}>Save</Button>
        </>
      }
    >
      <form
        id="agent"
        {...accent(look.color)}
        className="grid gap-6 [&>*]:min-w-0"
        onSubmit={e => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          const text = (name: string) => String(form.get(name))
          save.mutate({
            name: text("name"),
            role: text("role"),
            look,
            systemPrompt: text("systemPrompt"),
            defaultAssumptions: lines(text("assumptions")),
            starters: lines(text("starters")),
          })
        }}
      >
        <ErrorNote error={save.error} />
        <section>
          <Stage look={look} mood={mood}>
            <Button size="icon" aria-label="Random look" className="absolute top-3 right-3" onClick={() => setLook(shuffled())}><Dices className="size-4" /></Button>
          </Stage>
          <div role="radiogroup" aria-label="Mood" className="mt-2.5 flex flex-wrap justify-center gap-1.5">
            {MOODS.map(m => (
              <Pressable
                key={m.mood}
                role="radio"
                aria-checked={m.mood === mood}
                onClick={() => setMood(m.mood)}
                className={`rounded-full border px-3 py-1.5 text-compact font-medium pointer-coarse:py-2 ${m.mood === mood ? "border-brand bg-wash text-strong" : "border-line-strong text-dim hover:bg-wash"}`}
              >
                {m.label}
              </Pressable>
            ))}
          </div>
        </section>

        <section>
          <div role="tablist" aria-label="Wardrobe" className="mb-3 flex gap-1 overflow-x-auto rounded-md bg-subtle p-1">
            {(["costumes", ...SLOTS] as const).map(t => (
              <Pressable
                key={t}
                role="tab"
                aria-selected={t === tab}
                onClick={() => openTab(t)}
                className={`flex flex-1 justify-center rounded-sm px-2 py-1.5 text-compact font-semibold pointer-coarse:py-2.5 ${t === tab ? "bg-raised text-strong" : "text-dim"}`}
              >
                {t === "costumes" ? "Sets" : TABS[t].label}
              </Pressable>
            ))}
          </div>
          <div role="radiogroup" aria-label={slot ? TABS[slot].label : "Sets"} className="flex items-start gap-2 overflow-x-auto p-0.5 sm:flex-wrap">
            {slot ? (
              <>
                <Tile label="None" on={!worn} onClick={() => setLook(wear(look, slot, undefined))}>
                  <Ban className="m-auto size-6 text-faint" />
                </Tile>
                {WARDROBE[slot].map(item => (
                  <Tile
                    key={item}
                    label={drawings[item].label}
                    on={worn?.item === item}
                    color={look.color}
                    onClick={() => worn?.item !== item && setLook(wear(look, slot, item))}
                  >
                    <Cat still look={wear({ color: look.color }, slot, item)} mood={slot === "prop" ? "working" : "portrait"} viewBox={TABS[slot].view} className="size-full" />
                  </Tile>
                ))}
              </>
            ) : (
              COSTUMES.map(c => (
                <Tile key={c.name} label={c.name} on={c.look === look} color={c.look.color} onClick={() => setLook(c.look)}>
                  <Cat still look={c.look} mood="portrait" viewBox="10 0 380 380" className="size-full" />
                </Tile>
              ))
            )}
          </div>
          {slot && worn && (
            <Swatches
              label={`${TABS[slot].label} color`}
              value={worn.tint ?? drawings[worn.item].tint}
              onPick={tint => setLook(wear(look, slot, worn.item, tint))}
            />
          )}
        </section>

        <section>
          <SectionTitle>Theme color</SectionTitle>
          <Swatches label="Theme color" value={look.color} onPick={color => setLook({ ...look, color })} />
        </section>

        <section className="grid gap-4">
          <Field label="Name"><Input name="name" required maxLength={40} defaultValue={initial.name} /></Field>
          <Field label="Role"><Input name="role" maxLength={80} defaultValue={initial.role} placeholder="Tee times and swing tips" /></Field>
          <Field label="Instructions"><Textarea name="systemPrompt" maxLength={8000} defaultValue={initial.systemPrompt} className="field-sizing-content min-h-28" /></Field>
          <Field label="Assumptions, one per line"><Textarea name="assumptions" defaultValue={initial.defaultAssumptions.join("\n")} className="field-sizing-content min-h-16" /></Field>
          <Field label="Suggested first messages, one per line"><Textarea name="starters" defaultValue={initial.starters.join("\n")} className="field-sizing-content min-h-16" /></Field>
        </section>
        {id && (boot.data?.personas.length ?? 0) > 1 && <Button variant="danger" className="justify-self-start" onClick={() => setDeleting(true)}>Delete agent</Button>}
      </form>
      <Sheet open={deleting} onOpenChange={setDeleting} title={`Delete ${initial.name}?`}>
        <p className="text-sm text-fg">Its instructions and look are lost. Its threads move to {boot.data?.personas.find(p => p.id !== id)?.name}.</p>
        <ErrorNote error={remove.error} />
        <div className="flex gap-2 pt-3">
          <Button className="flex-1" onClick={() => setDeleting(false)}>Cancel</Button>
          <Button variant="danger" className="flex-1" disabled={remove.isPending} onClick={() => remove.mutate()}>Delete</Button>
        </div>
      </Sheet>
    </Page>
  )
}

/** He watches the pointer, and screams when he is poked. */
function Stage({ look, mood, children }: { look: Look; mood: Mood; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [screaming, setScreaming] = useState(false)
  const watch = (e: PointerEvent) => {
    const { left, top, width, height } = box.current!.getBoundingClientRect()
    const x = Math.max(-1, Math.min(1, ((e.clientX - left) / width) * 2 - 1))
    const y = Math.max(-1, Math.min(1, ((e.clientY - top) / height) * 2 - 1))
    for (const [name, value] of [["--gaze-x", x], ["--gaze-y", y], ["--turn", x * 0.8]] as const) box.current!.style.setProperty(name, value.toFixed(2))
  }
  const lookBack = () => ["--gaze-x", "--gaze-y", "--turn"].forEach(name => box.current!.style.removeProperty(name))
  return (
    <div
      ref={box}
      data-dressing
      onPointerMove={watch}
      onPointerLeave={lookBack}
      onAnimationEnd={e => e.animationName === "cat-scream" && setScreaming(false)}
      style={{ backgroundColor: look.color }}
      className="relative flex h-80 justify-center overflow-hidden rounded-xl text-lightbox-fg"
    >
      <Pressable aria-label="Poke the cat" onClick={() => setScreaming(true)} className="mt-auto size-72">
        <Cat look={look} mood={mood} screaming={screaming} className="block size-full" />
      </Pressable>
      {children}
    </div>
  )
}

function Tile({ label, on, color, onClick, children }: { label: string; on: boolean; color?: string; onClick: () => void; children: ReactNode }) {
  return (
    <Pressable role="radio" aria-checked={on} onClick={onClick} className="w-20 shrink-0 rounded-lg text-center">
      <span style={{ backgroundColor: color }} className={`flex size-20 overflow-hidden rounded-lg border-2 bg-raised ${on ? "border-brand" : "border-transparent"}`}>{children}</span>
      <span className={`mt-1 block text-2xs leading-4 font-medium ${on ? "text-strong" : "text-dim"}`}>{label}</span>
    </Pressable>
  )
}

function Swatches({ label, value, onPick }: { label: string; value: string; onPick: (color: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="mt-2 flex flex-wrap items-center gap-1.5">
      {SWATCHES.map(color => (
        <Pressable
          key={color}
          role="radio"
          aria-checked={color === value}
          aria-label={color}
          onClick={() => onPick(color)}
          style={{ backgroundColor: color }}
          className={`size-8 rounded-full border-2 pointer-coarse:size-9 ${color === value ? "border-strong" : "border-line-strong"}`}
        />
      ))}
      <span className="w-14"><Input type="color" aria-label={`Other ${label.toLowerCase()}`} value={value} onChange={e => onPick(e.target.value)} /></span>
    </div>
  )
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="grid gap-1.5 text-compact font-semibold text-dim">
    {label}
    {children}
  </label>
)
