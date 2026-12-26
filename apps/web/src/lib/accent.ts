import type { CSSProperties } from "react"

/** Props that give everything inside an element the theme color of an agent. tokens.css adapts the color to the theme. */
export const accent = (color: string | undefined) => (color ? { "data-accent": "", style: { "--accent": color } as CSSProperties } : {})
