import { useCallback, useLayoutEffect, useRef, useState, type UIEvent } from "react"

/** Follows new content while the reader is at the end, and stops when they scroll up. */
export function useStickToEnd(ready: boolean) {
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const last = useRef({ top: 0, height: 0 })
  const [away, setAway] = useState(false)

  useLayoutEffect(() => {
    if (!ready || !content.current || !scroller.current) return
    const observer = new ResizeObserver(() => {
      if (stick.current) scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
    })
    observer.observe(content.current)
    observer.observe(scroller.current)
    return () => observer.disconnect()
  }, [ready])

  const onScroll = useCallback((e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    // Content can grow or shrink under the reader. Only a scroll upward means they left the end.
    if (atEnd) stick.current = true
    else if (el.scrollTop < last.current.top && el.scrollHeight >= last.current.height) stick.current = false
    last.current = { top: el.scrollTop, height: el.scrollHeight }
    setAway(!atEnd && !stick.current)
  }, [])

  const toEnd = useCallback(() => {
    stick.current = true
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [])

  return { scroller, content, away, onScroll, toEnd }
}
