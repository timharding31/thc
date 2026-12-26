import type { ItemId } from "@thc/gen-ui/look"
import { DARKER, LINE, SHADE, SHINE, TINT, type Drawing } from "./parts"

/*
 * What he does while an agent works. Each prop has a block in cat.css that moves his paws, his face and the prop's own parts.
 * `left` and `right` are in a paw, with the paw at 0,0. Everything else is in the coordinates of Cat.tsx.
 */

const Note = ({ at }: { at: string }) => <path transform={`translate(${at})`} d="M0 0V-30L22 -36V-8" {...LINE} stroke="currentColor" strokeWidth="5" />

const Plane = () => (
  <>
    <path d="M-34 -6L36 0L-22 22L-14 6Z" {...TINT} />
    <path d="M-34 -6L36 0L-14 6Z" {...SHINE} />
    <path d="M-14 6L36 0" {...LINE} style={{ stroke: DARKER, strokeWidth: 3 }} />
  </>
)

export const PROPS: Record<ItemId<"prop">, Drawing> = {
  bowl: {
    label: "Mixing bowl",
    tint: "#45a5a1",
    art: (
      <>
        <path d="M119 342Q200 322 281 342Q281 358 200 360Q119 358 119 342Z" style={{ fill: DARKER }} />
        <path d="M128 344Q200 329 272 344Q266 354 200 355Q134 354 128 344Z" fill="#f1d79c" />
        <path data-part="batter" d="M165 342Q200 335 235 341Q216 349 192 347Z" fill="#f9e8bd" />
      </>
    ),
    right: (
      <g transform="rotate(12)">
        <path d="M-5 -36H5L4 23H-4Z" fill="#b57f4b" /><path d="M-5 -36H-1V23H-4Z" fill="#90602f" />
        <path d="M0 22Q-20 46 0 61Q20 46 0 22V61" {...LINE} stroke="#dfe5ea" strokeWidth="3" />
      </g>
    ),
    over: (
      <>
        <path d="M119 342Q122 404 165 416H235Q278 404 281 342Q275 358 200 358Q125 358 119 342Z" {...TINT} />
        <path d="M119 342Q122 404 165 416H188Q145 396 141 354Q124 350 119 342Z" style={{ fill: DARKER }} />
        <path d="M255 355Q252 385 234 404Q244 400 255 385Q265 369 266 352Z" fill="#fff" opacity="0.3" />
        <g data-part="splash" fill="#f1d79c"><circle cx="160" cy="326" r="5" /><circle cx="206" cy="318" r="4" /><circle cx="250" cy="328" r="5" /></g>
      </>
    ),
  },
  keyboard: {
    label: "Keyboard",
    tint: "#3a3d4a",
    art: (
      <>
        <path d="M88 362H312L334 412H66Z" {...TINT} />
        {[0, 1, 2].map(row => (
          <g key={row} {...LINE} strokeWidth="9" stroke="#e7e9f0" strokeDasharray="12.5 9">
            <path d={`M${103 - row * 7} ${374 + row * 13}H${302 + row * 7}`} />
          </g>
        ))}
        <path d="M112 374h.1M290 387h.1" {...LINE} stroke="#ff7a6b" strokeWidth="12" />
      </>
    ),
    front: (
      <g data-part="glyphs" {...LINE} stroke="currentColor" strokeWidth="6">
        <path d="M34 176L16 192L34 208" /><path d="M366 128L384 144L366 160" /><path d="M58 96L42 132" />
      </g>
    ),
  },
  quill: {
    label: "Quill and scroll",
    tint: "#f4e3bd",
    art: (
      <>
        <path d="M112 330H262V424H112Z" {...TINT} />
        <path d="M106 320H268Q278 328 268 338H106Q96 328 106 320Z" {...TINT} />
        <path d="M106 331H268" {...SHADE} />
        <g data-part="ink" {...LINE} stroke="#4c3f6b" strokeWidth="4.5"><path d="M130 356Q138 350 146 356T162 356T178 356T194 356T210 356T226 356T242 356" pathLength="100" /><path d="M130 376Q138 370 146 376T162 376T178 376T194 376T210 376T226 376" pathLength="100" /></g>
      </>
    ),
    right: <><path d="M-12 22Q4 -20 22 -44Q34 -88 78 -108Q80 -56 40 -36Q20 -22 -12 22Z" fill="#fdfbf4" /><path d="M-14 26Q12 -28 66 -92" {...LINE} stroke="#8b8794" strokeWidth="3.5" /></>,
  },
  club: {
    label: "Golf club",
    tint: "#c3cad6",
    right: (
      <>
        <path d="M0 -26V40" {...LINE} stroke="#2c2a36" strokeWidth="11" />
        <path d="M0 40V134" {...LINE} stroke="#7e8594" strokeWidth="7" /><path d="M0 40V134" {...LINE} stroke="#dfe4ec" strokeWidth="3.5" />
        <path d="M-7 128Q-10 158 14 160Q44 158 46 144Q22 146 8 126Z" {...TINT} />
      </>
    ),
    over: (
      <>
        <path data-part="whoosh" d="M52 214Q90 400 200 404Q318 396 346 206Q300 366 200 372Q108 370 52 214Z" fill="currentColor" />
        <g data-part="ball"><circle r="13" fill="#fbfaf7" /><path d="M-4 -4h.1M4 -3h.1M0 4h.1" {...LINE} stroke="#b9b6c2" strokeWidth="3.5" /></g>
      </>
    ),
  },
  bulb: {
    label: "Light bulb",
    tint: "#ffd84a",
    left: (
      <g data-part="bulb">
        <circle data-part="glow" cy="-58" r="66" style={{ fill: "var(--tint)" }} />
        <path d="M-12 -8H12V-26Q14 -34 24 -46Q34 -78 0 -88Q-34 -78 -24 -46Q-14 -34 -12 -26Z" fill="#e8edf4" />
        <path data-part="lit" d="M-12 -8H12V-26Q14 -34 24 -46Q34 -78 0 -88Q-34 -78 -24 -46Q-14 -34 -12 -26Z" {...TINT} />
        <path d="M-6 -28L-9 -52L0 -44L9 -52L6 -28" {...LINE} stroke="#8a6a1c" strokeWidth="3" />
        <path d="M-13 -24H13V-2H-13Z" fill="#c3cad6" /><path d="M-13 -17H13M-13 -10H13" {...LINE} stroke="#7e8594" strokeWidth="3" />
      </g>
    ),
  },
  decks: {
    label: "Turntable",
    tint: "#8b5cf6",
    art: (
      <>
        <path d="M74 352H326L350 416H50Z" fill="#2c2a36" />
        <ellipse cx="156" cy="382" rx="74" ry="27" fill="#15131c" />
        <ellipse cx="156" cy="382" rx="56" ry="20" {...LINE} stroke="#4a4658" strokeWidth="2.5" />
        <g data-part="record"><path d="M156 382L216 371M156 382L96 393" {...LINE} stroke="#8a8796" strokeWidth="4" /></g>
        <ellipse cx="156" cy="382" rx="24" ry="9" {...TINT} />
        <path d="M254 368V404M282 368V404M310 368V404" {...LINE} stroke="#6b6878" strokeWidth="4" />
        <path data-part="fader" d="M247 390H261M303 378H317" {...LINE} style={{ stroke: "var(--tint)", strokeWidth: 9 }} />
      </>
    ),
    front: <g style={{ color: "var(--tint)" }}><g data-part="note-1"><Note at="40 200" /></g><g data-part="note-2"><Note at="346 170" /></g></g>,
  },
  football: {
    label: "Football",
    tint: "#96512b",
    front: (
      <g data-part="toss">
        <path d="M-44 0Q-24 -28 0 -28Q24 -28 44 0Q24 28 0 28Q-24 28 -44 0Z" {...TINT} />
        <path d="M-30 -17Q-22 0 -30 17M30 -17Q22 0 30 17" {...LINE} stroke="#fff" strokeWidth="5" />
        <path d="M-14 -6H14M-9 -12V0M0 -12V0M9 -12V0" {...LINE} stroke="#fff" strokeWidth="4" />
      </g>
    ),
  },
  plane: {
    label: "Paper plane",
    tint: "#eaf3fb",
    back: <g data-part="orbit-back"><Plane /></g>,
    front: <g data-part="orbit-front"><Plane /></g>,
  },
  wine: {
    label: "Glass of Beaujolais",
    tint: "#8e1537",
    right: (
      <>
        <path d="M0 0V34M-20 36H20" {...LINE} stroke="#aab4c4" strokeWidth="5" />
        <path d="M-28 -72Q-40 -10 0 -2Q40 -10 28 -72Z" fill="#eaf3fb" opacity="0.45" />
        <g data-part="wine"><path d="M-32 -38Q-32 -10 0 -6Q32 -10 32 -38Q0 -31 -32 -38Z" style={{ fill: "var(--tint)" }} /></g>
        <path d="M-28 -72Q-40 -10 0 -2Q40 -10 28 -72Z" {...LINE} stroke="#dfe8f2" strokeWidth="4" />
        <path d="M-22 -60Q-28 -34 -20 -20" {...LINE} stroke="#fff" strokeWidth="4" opacity="0.8" />
      </>
    ),
  },
  bag: {
    label: "Shopping bag",
    tint: "#e2596b",
    art: (
      <g data-part="bag">
        <path d="M168 330Q168 292 200 292Q232 292 232 330" {...LINE} style={{ stroke: DARKER, strokeWidth: 6 }} />
        <path data-part="tissue" d="M132 336L142 308L160 326L174 300L194 324L212 298L228 324L246 304L268 336Z" fill="#ffd3da" />
        <path d="M124 332H276L288 420H112Z" {...TINT} />
        <path d="M250 332H276L288 420H256Z" {...SHADE} />
        <path d="M200 398Q172 378 178 364Q188 352 200 366Q212 352 222 364Q228 378 200 398Z" fill="#fff" opacity="0.9" />
      </g>
    ),
  },
  yarn: {
    label: "Ball of yarn",
    tint: "#e0599b",
    art: (
      <g data-part="yarn">
        <path d="M30 24Q80 44 120 18" {...LINE} style={{ stroke: "var(--tint)", strokeWidth: 5 }} />
        <g data-part="yarn-spin"><circle r="40" {...TINT} /><path d="M-34 -16Q0 -36 34 -14M-39 2Q0 -18 39 6M-34 20Q0 0 32 24M-18 -34Q-30 0 -14 36M6 -38Q22 0 10 38" {...LINE} style={{ stroke: DARKER, strokeWidth: 3.5 }} /></g>
      </g>
    ),
  },
}
