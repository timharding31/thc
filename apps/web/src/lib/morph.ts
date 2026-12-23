import { flushSync } from "react-dom"

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * Runs `navigate` while the elements that `find` returns before it turn into the ones it returns after.
 * Two elements cannot share a name, so each side has its `data-morph` name only while it is needed. app.css has the timing.
 */
function morph(navigate: () => void, find: () => HTMLElement[]) {
  if (!("startViewTransition" in document) || reducedMotion()) return navigate()
  let named: HTMLElement[] = []
  const rename = (next: HTMLElement[]) => {
    for (const el of named) el.style.viewTransitionName = ""
    for (const el of next) el.style.viewTransitionName = el.dataset.morph!
    named = next
  }
  rename(find())
  const move = document.startViewTransition(() => {
    flushSync(navigate)
    rename(find())
  })
  void move.finished.finally(() => rename([]))
}

/** Between Home and a thread. The thread's header always has the names, so only its row on Home needs them. */
export function morphThread(id: string, navigate: () => void) {
  morph(navigate, () => [...document.querySelectorAll<HTMLElement>(`[data-thread="${CSS.escape(id)}"] [data-morph]`)])
}

/** Between a canvas and the last of its rows on the screen. */
export function morphCanvas(id: string, navigate: () => void) {
  morph(navigate, () => {
    const onScreen = (el: HTMLElement) => {
      const box = el.getBoundingClientRect()
      return box.bottom > 0 && box.top < innerHeight
    }
    const end =
      document.querySelector<HTMLElement>("[data-canvas-pane]") ??
      [...document.querySelectorAll<HTMLElement>(`[data-canvas-row="${CSS.escape(id)}"]`)].findLast(onScreen)
    return end ? [end, ...end.querySelectorAll<HTMLElement>("[data-morph]")] : []
  })
}
