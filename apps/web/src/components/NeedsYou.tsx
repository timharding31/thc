import { useCallback, useLayoutEffect, useRef, useState } from "react"
import { Link } from "react-router"
import type { InboxItem } from "../lib/api"
import { usePersona } from "../lib/hooks"
import { reducedMotion } from "../lib/morph"
import { SectionTitle } from "./Bits"
import { InboxCard } from "./InboxCard"

/** The first open decisions, plus answered ones until they have reached their cat. */
export function useDecisions(needs: InboxItem[]) {
  const top = needs.slice(0, 3)
  const [shown, setShown] = useState(top)
  const leaving = shown.filter(s => !needs.some(n => n.id === s.id))
  const cards = [...top, ...leaving].toSorted((a, b) => b.createdAt - a.createdAt)
  if (cards.length !== shown.length || cards.some((c, i) => c !== shown[i])) setShown(cards)
  const remove = useCallback((id: string) => setShown(s => s.filter(i => i.id !== id)), [])
  return { cards, leaving, remove }
}

export function NeedsYou({ needs, cards, leaving, onGone }: { needs: InboxItem[]; cards: InboxItem[]; leaving: InboxItem[]; onGone: (id: string) => void }) {
  if (!cards.length) return null
  return (
    // Above the agents, because an answered card flies over them.
    <section className="relative z-10">
      <SectionTitle>Needs your call</SectionTitle>
      <div className="grid grid-cols-1 gap-2.5">
        {cards.map(i => <Decision key={i.id} item={i} leaving={leaving.includes(i)} onGone={onGone} />)}
      </div>
      {needs.length > 3 && <Link to="/inbox" className="mt-2 inline-block text-sm font-medium text-brand-text">{needs.length - 3} more</Link>}
    </section>
  )
}

/** Once answered, the card flies to its agent's cat and the space it took closes. */
function Decision({ item, leaving, onGone }: { item: InboxItem; leaving: boolean; onGone: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const { id } = item
  const agent = usePersona(item.personaId)?.id
  useLayoutEffect(() => {
    if (!leaving) return
    const slot = ref.current!
    const section = slot.closest("section")!
    if (reducedMotion()) return onGone(id)

    const from = slot.getBoundingClientRect()
    const to = agent ? document.querySelector(`[data-agent="${CSS.escape(agent)}"]`)?.getBoundingClientRect() : undefined
    const x = to ? to.x + to.width / 2 - from.x - from.width / 2 : 0
    const y = to ? to.y + to.height / 2 - from.y - from.height / 2 : 0
    const last = !section.querySelector("[data-decision]:not([inert])")
    // The last card takes the whole section with it. The negative margin closes the grid gap after the box.
    const box = last ? section : slot
    const gap = getComputedStyle(box.parentElement!).rowGap
    const moves = [
      slot.firstElementChild!.animate(
        [{}, { opacity: 1, offset: 0.5 }, { opacity: 0, transform: `translate(${x}px, ${y}px) scale(0.12)` }],
        { duration: 420, easing: "cubic-bezier(0.4, 0, 0.7, 0.4)", fill: "forwards" },
      ),
      box.animate(
        [{ height: `${box.offsetHeight}px`, marginBottom: "0px" }, { height: "0px", marginBottom: `-${gap}` }],
        { duration: 500, delay: 80, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)", fill: "both" },
      ),
    ]
    if (last) moves.push(section.querySelector("h2")!.animate([{}, { opacity: 0 }], { duration: 150, fill: "forwards" }))
    moves[1].onfinish = () => onGone(id)
    return () => moves.forEach(m => m.cancel())
  }, [leaving, id, agent, onGone])

  return (
    <div ref={ref} data-decision inert={leaving} className="min-w-0">
      <InboxCard item={item} compact />
    </div>
  )
}
