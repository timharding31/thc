import { flushSync } from "react-dom"

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/** Navigates between Home and a thread while the thread's row on Home and its header turn into each other. app.css has the timing. */
export function morphThread(id: string, navigate: () => void) {
  if (!("startViewTransition" in document) || reducedMotion()) return navigate()
  // The header always has these names. Two elements cannot share one, so only this thread's row gets them, and only for the move.
  const nameRow = (on: boolean) => {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-thread="${CSS.escape(id)}"] [data-morph]`)) el.style.viewTransitionName = on ? el.dataset.morph! : ""
  }
  nameRow(true)
  const move = document.startViewTransition(() => {
    flushSync(navigate)
    nameRow(true)
  })
  void move.finished.finally(() => nameRow(false))
}
