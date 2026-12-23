import { Button, useTheme } from "@thc/ui"
import { ZoomIn, ZoomOut } from "lucide-react"
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react"

const HUES = ["brand", "purple", "success", "warning", "danger", "need"]

/** Mermaid needs plain color values, and the tokens use oklch(), color-mix() and transparency. So this paints each one on the card color and reads the pixel. */
function themeVariables(el: HTMLElement) {
  const style = getComputedStyle(el)
  const token = (name: string) => style.getPropertyValue(name).trim()
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 1
  const paint = canvas.getContext("2d", { willReadFrequently: true })
  if (!paint) throw new Error("This browser cannot read the theme colors")
  const color = (name: string) => {
    for (const layer of ["--card", name]) {
      paint.fillStyle = token(layer)
      paint.fillRect(0, 0, 1, 1)
    }
    const [r, g, b] = paint.getImageData(0, 0, 1, 1).data
    return `rgb(${r}, ${g}, ${b})`
  }
  const text = color("--fg-strong")
  // Mermaid would compute these from the base colors, and in the dark theme they come out black.
  const inks = HUES.map(h => color(`--${h}`))
  const fills = HUES.map(h => color(h === "brand" ? "--wash-strong" : `--${h}-bg`))
  return {
    darkMode: style.colorScheme === "dark",
    fontFamily: token("--font-sans"),
    background: color("--card"),
    primaryColor: color("--wash-strong"),
    primaryTextColor: text,
    primaryBorderColor: color("--brand"),
    secondaryColor: color("--purple-bg"),
    secondaryTextColor: text,
    secondaryBorderColor: color("--purple"),
    tertiaryColor: color("--success-bg"),
    tertiaryTextColor: text,
    tertiaryBorderColor: color("--success"),
    textColor: color("--fg"),
    nodeTextColor: text,
    titleColor: text,
    lineColor: color("--fg-dim"),
    edgeLabelBackground: color("--card"),
    clusterBkg: color("--bg-subtle"),
    clusterBorder: color("--line-strong"),
    noteBkgColor: color("--warning-bg"),
    noteTextColor: text,
    noteBorderColor: color("--warning"),
    cScale: [...fills, ...fills],
    cScaleInv: [...inks, ...inks],
    cScaleLabel: Array(12).fill(text),
    git: [...inks, ...inks.slice(0, 2)],
    gitBranchLabel: Array(8).fill(color("--card")),
  }
}

async function draw(id: string, source: string, el: HTMLElement) {
  // oxlint-disable-next-line no-restricted-imports -- the one lazy import that the rule points to
  const { default: mermaid } = await import("mermaid")
  const { svg, width } = await mermaid.render(id, source, {
    config: {
      // The source comes from the model. Mermaid 13 has no HTML labels, and `secure` keeps the source from asking for them if they return.
      securityLevel: "strict",
      secure: ["htmlLabels", "theme", "themeCSS", "themeVariables", "darkMode", "fontFamily", "altFontFamily"],
      suppressErrorRendering: true,
      theme: "base",
      themeVariables: themeVariables(el),
    },
  })
  // A link must not replace the app. Mermaid escapes text, so this only matches real links.
  return { svg: svg.replaceAll("<a href=", '<a target="_blank" href='), width }
}

/** Mermaid's text is 16px at a zoom of 1, so a diagram opens with text of at least 12px. */
const MIN_OPENING_ZOOM = 0.75
const MAX_ZOOM = 4
const BUTTON_STEP = 1.4

type Point = { x: number; y: number }

/** Where a point on the screen is in the drawing, as a fraction of its size. */
function locate(root: HTMLElement, { x, y }: Point): Point {
  const box = root.firstElementChild!.getBoundingClientRect()
  return { x: (x - box.left) / box.width, y: (y - box.top) / box.height }
}

/** Scales the drawing, and scrolls so that its `anchor` is at `to` on the screen. */
function zoomBy(root: HTMLElement, naturalWidth: number, factor: number, anchor: Point, to: Point) {
  const drawing = root.firstElementChild as HTMLElement
  const old = drawing.getBoundingClientRect()
  const zoom = old.width / naturalWidth
  // The user can zoom out until the whole drawing shows.
  const min = Math.min(1, zoom * Math.min(1, root.clientWidth / old.width, root.clientHeight / old.height))
  const next = Math.min(MAX_ZOOM, Math.max(min, zoom * factor))
  drawing.style.width = `${naturalWidth * next}px`
  const now = drawing.getBoundingClientRect()
  root.scrollLeft += now.left + anchor.x * now.width - to.x
  root.scrollTop += now.top + anchor.y * now.height - to.y
}

/** Zooms on a two-finger pinch, and on a trackpad pinch, which Chrome sends as a wheel event with ctrlKey. */
function listenForPinch(root: HTMLElement, naturalWidth: number) {
  const stop = new AbortController()
  // React's own touch and wheel listeners are passive, so they cannot keep the page from zooming.
  const options = { passive: false, signal: stop.signal }
  // One anchor for the whole pinch: near an edge the drawing cannot scroll far enough at first, and later it can.
  let fingers: { anchor: Point; spread: number } | null = null
  let trackpad: { anchor: Point; at: number } | null = null
  const onTouch = (e: TouchEvent) => {
    if (e.touches.length !== 2) {
      fingers = null
      return
    }
    e.preventDefault()
    const [a, b] = e.touches
    const middle = { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }
    const spread = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    fingers ??= { anchor: locate(root, middle), spread }
    zoomBy(root, naturalWidth, spread / fingers.spread, fingers.anchor, middle)
    fingers.spread = spread
  }
  root.addEventListener("touchstart", onTouch, options)
  root.addEventListener("touchmove", onTouch, options)
  root.addEventListener("touchend", onTouch, options)
  root.addEventListener("touchcancel", onTouch, options)
  root.addEventListener(
    "wheel",
    e => {
      if (!e.ctrlKey) return
      e.preventDefault()
      // One notch of a mouse wheel is about 100, and one event of a trackpad pinch is under 10.
      const delta = Math.max(-25, Math.min(25, e.deltaY))
      const pointer = { x: e.clientX, y: e.clientY }
      // Wheel events have no start or end, so a pause ends the pinch.
      const anchor = trackpad && e.timeStamp - trackpad.at < 200 ? trackpad.anchor : locate(root, pointer)
      trackpad = { anchor, at: e.timeStamp }
      zoomBy(root, naturalWidth, Math.exp(-delta / 100), anchor, pointer)
    },
    options,
  )
  return () => stop.abort()
}

/** `children` go in the row with the zoom buttons. */
export function Diagram({ title, source, children }: { title: string; source: string; children: ReactNode }) {
  const theme = useTheme()
  const id = `diagram-${useId().replace(/\W/g, "")}`
  const root = useRef<HTMLDivElement>(null)
  const [result, setResult] = useState<{ svg: string; width: number } | { error: string } | null>(null)

  useEffect(() => {
    if (!root.current) return
    let current = true
    draw(id, source, root.current).then(
      drawn => current && setResult(drawn),
      (e: unknown) => current && setResult({ error: e instanceof Error ? e.message : String(e) }),
    )
    return () => {
      current = false
    }
  }, [id, source, theme])

  const width = result && "svg" in result ? result.width : null
  useLayoutEffect(() => {
    if (!root.current || width === null) return
    const drawing = root.current.firstElementChild as HTMLElement
    drawing.style.width = `${width * Math.min(1, Math.max(MIN_OPENING_ZOOM, root.current.clientWidth / width))}px`
    return listenForPinch(root.current, width)
  }, [width])

  const zoomFromCenter = (factor: number) => {
    if (!root.current || width === null) return
    const box = root.current.getBoundingClientRect()
    const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    zoomBy(root.current, width, factor, locate(root.current, center), center)
  }

  return (
    <>
      <div ref={root} className="min-h-0 touch-pan-x touch-pan-y overflow-auto">
        {result && "svg" in result && (
          <div role="img" aria-label={title} className="mx-auto [&>svg]:max-w-none!" dangerouslySetInnerHTML={{ __html: result.svg }} />
        )}
        {result && "error" in result && (
          <>
            <pre role="alert" className="font-mono text-compact whitespace-pre-wrap text-danger">{result.error}</pre>
            <pre className="mt-3 font-mono text-compact whitespace-pre-wrap text-fg">{source}</pre>
          </>
        )}
      </div>
      <div className="mt-4 flex shrink-0 items-center gap-2">
        {children}
        {width !== null && (
          <div className="ml-auto flex gap-1">
            <Button size="icon" variant="ghost" aria-label="Zoom out" onClick={() => zoomFromCenter(1 / BUTTON_STEP)}><ZoomOut className="size-4" /></Button>
            <Button size="icon" variant="ghost" aria-label="Zoom in" onClick={() => zoomFromCenter(BUTTON_STEP)}><ZoomIn className="size-4" /></Button>
          </div>
        )}
      </div>
    </>
  )
}
