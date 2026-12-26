import type { CSSProperties, ReactNode } from "react"
import art from "./art.json"

/** One thing the cat can wear or hold. */
export interface Drawing {
  label: string
  /** Its main color until the user picks another. */
  tint: string
  /** Behind the cat. */
  back?: ReactNode
  /** In its usual place. */
  art?: ReactNode
  /** In front of `art`. For clothes and neckwear, also in front of his ruff. */
  over?: ReactNode
  /** The hat covers both ears. */
  tucksEars?: boolean
  /** The colors of a sleeve and its shaded side. Without them his forelegs are bare. */
  sleeve?: [string, string]
  /** The garment leaves his chest fur in view. */
  bare?: boolean
  /** What each paw holds, with the paw at 0,0. */
  left?: ReactNode
  right?: ReactNode
  /** In front of the paws. */
  front?: ReactNode
}

const light = (hex: string) => [0.3, 0.59, 0.11].reduce((sum, weight, i) => sum + weight * parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16), 0)
/** The color `fill` of a garment whose main color is `base`. Once the user picks a tint, it is the same shade of that tint. */
export const dyed = (fill: string, base: string) => {
  const [was, now] = [light(base), light(fill)]
  const mix = now > was ? `#fff ${Math.round(((now - was) / (255 - was)) * 100)}%` : `#000 ${Math.round((1 - now / was) * 100)}%`
  return `color-mix(in srgb, color-mix(in srgb, var(--tint), ${mix}) var(--dye, 0%), ${fill})`
}

/** The art is traced on a 1024 canvas. Everything else about the cat is on a 400 one. */
export const Scaled = ({ children }: { children: ReactNode }) => <g transform={`scale(${400 / 1024})`}>{children}</g>

/** A piece of the traced icons. `dye` lists the fills that follow the tint, with the main color first. */
export const Traced = ({ part, dye = [] }: { part: keyof typeof art; dye?: string[] }) =>
  // The thin stroke closes the hairline gaps between two fills.
  art[part].map(([fill, d]) => {
    const color = dye.includes(fill) ? dyed(fill, dye[0]) : fill
    return <path key={fill + d.slice(0, 12)} d={d} fillRule="evenodd" strokeWidth="1.6" strokeLinejoin="round" style={{ fill: color, stroke: color }} />
  })

/** Shapes in the tint of the item, and shade and shine that work on any tint. */
export const TINT: { style: CSSProperties } = { style: { fill: "var(--tint)" } }
export const DARKER = "color-mix(in srgb, var(--tint) 72%, #1a1424)"
export const SHADE = { fill: "#150e2a", opacity: 0.2 }
export const SHINE = { fill: "#fff", opacity: 0.3 }
export const LINE = { fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const
