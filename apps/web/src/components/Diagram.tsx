import { useTheme } from "@thc/ui"
import { useEffect, useId, useRef, useState } from "react"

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

export function Diagram({ title, source }: { title: string; source: string }) {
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

  return (
    <div ref={root} className="overflow-x-auto">
      {result && "svg" in result && (
        <div role="img" aria-label={title} style={{ width: result.width }} dangerouslySetInnerHTML={{ __html: result.svg }} />
      )}
      {result && "error" in result && (
        <>
          <pre role="alert" className="font-mono text-compact whitespace-pre-wrap text-danger">{result.error}</pre>
          <pre className="mt-3 font-mono text-compact whitespace-pre-wrap text-fg">{source}</pre>
        </>
      )}
    </div>
  )
}
