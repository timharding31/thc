import { useId } from "react"
import codeArt from "../assets/cats/coding-mint-green.webp"
import mealsArt from "../assets/cats/cooking-red.webp"
import hermesArt from "../assets/cats/hermes-blue.webp"
import "./cat.css"

export type Mood = "working" | "needs" | "idle" | "gone"

/** `parts` outlines the pieces that move on their own, in the pixels of the 256px picture. */
interface Art {
  src: string
  outfit: "helmet" | "chef" | "glasses"
  parts: Record<string, string>
}

const ART: Record<string, Art> = {
  "/avatars/hermes-blue.webp": {
    src: hermesArt,
    outfit: "helmet",
    parts: {
      "wing-right": "153,22 178,34 198,54 196,82 187,82 178,67 168,57 157,51",
      "wing-left": "40,24 72,40 86,54 90,66 88,82 93,96 80,97 70,85 54,80 48,66 41,48",
    },
  },
  "/avatars/cooking-red.webp": {
    src: mealsArt,
    outfit: "chef",
    parts: {
      hat: "80,43 82,30 92,22 108,20 118,12 133,11 147,13 158,18 170,20 178,31 178,44 170,54 165,58 166,74 133,71 101,75 98,61 88,56",
      "ear-left": "70,58 78,57 92,65 102,75 92,86 80,90 72,80",
      "ear-right": "168,72 180,63 196,58 196,72 190,84 180,82",
    },
  },
  "/avatars/coding-mint-green.webp": {
    src: codeArt,
    outfit: "glasses",
    parts: {
      "ear-left": "74,42 80,39 92,46 106,58 112,68 96,86 80,92 72,70",
      "ear-right": "160,62 176,50 190,41 193,52 189,70 180,80 168,72",
    },
  },
}

/** The agent's cat, acting out what the agent is doing. An avatar without a cutout shows as its plain picture. */
export function Cat({ avatar, mood, className }: { avatar: string; mood: Mood; className: string }) {
  const id = useId()
  const art = ART[avatar]
  if (!art) return mood === "gone" ? null : <img src={avatar} alt="" className="m-auto size-14 rounded-full" />
  const parts = Object.entries(art.parts)
  const picture = <image href={art.src} width="256" height="256" />
  return (
    <svg viewBox="0 0 256 256" aria-hidden data-mood={mood} data-outfit={art.outfit} className={`overflow-visible ${className}`}>
      <defs>
        <mask id={`${id}body`}>
          <rect width="256" height="256" />
          {parts.map(([name, points]) => <polygon key={name} data-hole points={points} />)}
        </mask>
        {parts.map(([name, points]) => (
          // The stroke overlaps the body a little, so no seam shows between the two.
          <mask key={name} id={id + name}><polygon points={points} strokeWidth="2" /></mask>
        ))}
        <clipPath id={`${id}eyes`}>
          <path d="M112 101Q127 97 141 106L142 121Q128 126 117 119ZM160 107Q172 99 184 102L180 117Q172 124 162 120Z" />
        </clipPath>
        <clipPath id={`${id}lenses`}>
          <path d="M111 101H147L144 126H115ZM160 101H194L191 124H164Z" />
        </clipPath>
      </defs>
      <g data-part="cat">
        <g data-part="breath">
          <g data-part="body">
            <g mask={`url(#${id}body)`}>{picture}</g>
            {parts.map(([name]) => <g key={name} data-part={name}><g mask={`url(#${id}${name})`}>{picture}</g></g>)}
            <g clipPath={`url(#${id}eyes)`}>
              <g data-part="lids">
                <rect x="108" y="92" width="80" height="34" />
                <path d="M116 115Q128 124 140 117M162 117Q172 123 181 114" strokeWidth="3.5" />
              </g>
            </g>
            {art.outfit === "glasses" && (
              <g clipPath={`url(#${id}lenses)`}>
                <path data-part="glint" d="M90 95h12l-12 36h-12zM107 95h5l-12 36h-5z" />
              </g>
            )}
          </g>
        </g>
      </g>
    </svg>
  )
}
