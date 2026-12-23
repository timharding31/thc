import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { reducedMotion } from "../lib/morph"

/** When `fresh` on mount, the cat on the message box throws the cards inside to their places. */
export function Deal({ fresh, children }: { fresh: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [deal] = useState(fresh)
  useLayoutEffect(() => {
    const cat = document.querySelector("[data-cat-stage]")?.firstElementChild
    if (!deal || !cat || reducedMotion()) return
    const cards = [...ref.current!.querySelectorAll("[data-card]")]
    let moves = cards.map(c => c.animate({ opacity: [0, 0] }, 1000))
    const throwAll = () => {
      moves.forEach(m => m.cancel())
      const from = cat.getBoundingClientRect()
      moves = cards.flatMap((card, i) => {
        const to = card.getBoundingClientRect()
        const x = from.x + from.width / 2 - to.x - to.width / 2
        const y = from.y + from.height * 0.6 - to.y - to.height / 2
        const delay = Math.min(i, 6) * 130
        return [
          card.animate(
            [{ opacity: 0, transform: `translate(${x}px, ${y}px) scale(0.1) rotate(${i % 2 ? 14 : -14}deg)` }, { opacity: 1, offset: 0.18 }, { opacity: 1, transform: "none" }],
            { duration: 560, delay, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)", fill: "backwards" },
          ),
          cat.animate([{}, { transform: "scale(1.1, 0.86)", offset: 0.3 }, { transform: "translateY(-3px) scale(0.96, 1.07)", offset: 0.62 }, {}], { duration: 210, delay }),
        ]
      })
    }
    // The thread scrolls to its end late in the next frame. Only after that are the cards in place.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(throwAll)
    })
    return () => {
      cancelAnimationFrame(frame)
      moves.forEach(m => m.cancel())
    }
  }, [deal])
  return <div ref={ref} className="grid gap-3 [&>*]:min-w-0">{children}</div>
}
