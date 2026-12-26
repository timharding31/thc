import type { ItemId, Look, Slot } from "@thc/gen-ui/look"
import { memo, useId, type CSSProperties, type ReactNode } from "react"
import { LINE, Scaled, Traced, type Drawing } from "./parts"
import { PROPS } from "./props"
import { CLOTHING, EYEWEAR, HEADWEAR, NECKWEAR } from "./wardrobe"
import "./cat.css"

/** In a "portrait" he is awake and has nothing to do. */
export type Mood = "working" | "needs" | "idle" | "gone" | "portrait"

/*
 * Beaujolais, a blue point Neva Masquerade. His head, ears and clothes are traced from his app icons (art.json).
 * The expressions, forelegs and props are drawn here in the same flat style, after photos of him.
 * cat.css moves him. It animates a few numbers, such as --lid and --mouth, and each part works out its own place from them.
 */

export const DRAWINGS: { [S in Slot]: Record<ItemId<S>, Drawing> } & Record<Slot, Record<string, Drawing>> = {
  headwear: HEADWEAR,
  eyewear: EYEWEAR,
  neckwear: NECKWEAR,
  clothing: CLOTHING,
  prop: PROPS,
}

const POINT = "#a69c95"
const POINT_SHADE = "#8f8580"
const MASK = "#6b7486"
const INK = "#263143"
const LIP = "#4b5467"
const WHITE = "#fcfaf5"

/** One eye in his three states: the stare from the icons, wide awake, and shut. */
interface EyeShape {
  rest: { iris: string; at: [number, number]; r: [number, number] }
  wide: { liner: string; iris: string; at: [number, number]; r: [number, number] }
  shut: string
  creases: string
}
const LEFT_EYE: EyeShape = {
  rest: { iris: "M468 437Q473 420 500 416Q537 414 549 446Q555 466 550 480Q520 492 492 477Q472 461 468 437Z", at: [517, 445], r: [17, 28] },
  wide: {
    liner: "M446 421Q472 392 514 393Q557 398 567 446Q571 466 566 480Q544 496 514 494Q476 488 462 454Q457 434 446 421Z",
    iris: "M467 438Q478 408 514 406Q549 410 555 448Q555 474 516 483Q480 476 467 438Z",
    at: [514, 445],
    r: [25, 30],
  },
  shut: "M462 424Q498 440 552 482Q548 490 536 484Q490 456 462 424Z",
  creases: "M546 492Q556 500 566 500M470 462Q496 480 516 486",
}
const RIGHT_EYE: EyeShape = {
  rest: { iris: "M654 471Q650 440 672 424Q692 413 713 419Q720 430 717 447Q710 475 686 484Q665 487 654 471Z", at: [683, 446], r: [14.5, 27] },
  wide: {
    liner: "M643 480Q639 460 644 440Q654 400 692 393Q728 392 749 416Q739 432 735 452Q722 486 688 494Q660 495 643 480Z",
    iris: "M653 450Q658 412 692 406Q720 408 726 434Q722 474 686 483Q654 478 653 450Z",
    at: [689, 444],
    r: [21.5, 30],
  },
  shut: "M726 424Q702 440 654 482Q656 490 668 484Q704 458 726 424Z",
  creases: "M660 492Q654 499 646 500M722 462Q704 480 688 486",
}

function Eye({ shape, part, clip }: { shape: EyeShape; part: "eyeL" | "eyeR"; clip: string }) {
  const { rest, wide } = shape
  const ball = (name: string, iris: string, [x, y]: [number, number], [rx, ry]: [number, number], liner: ReactNode) => (
    <g data-part={name}>
      {liner}
      <clipPath id={clip + name}><path d={iris} /></clipPath>
      <g clipPath={`url(#${clip}${name})`}>
        <path d="M400 380H800V520H400Z" fill="#35aeea" />
        <path d="M400 380H800V426H400Z" fill="#1e86c8" />
        <g data-part="gaze"><g transform={`translate(${x} ${y})`}><ellipse data-part="pupil" rx={rx} ry={ry} fill={INK} /></g></g>
        <path data-part="lid" d="M400 260H800V396Q600 408 400 392Z" fill={MASK} stroke={INK} strokeWidth="10" />
      </g>
      <circle data-part="shine" cx={x + 10} cy={y - 11} r="8.5" fill={WHITE} />
    </g>
  )
  return (
    <>
      <g data-part="open">
        {ball("rest", rest.iris, rest.at, rest.r, <Traced part={part} />)}
        {ball("wide", wide.iris, wide.at, wide.r, <path d={wide.liner} fill={INK} />)}
      </g>
      <g data-part="shut"><path d={shape.shut} fill={INK} /><path d={shape.creases} {...LINE} stroke="#565f74" strokeWidth="5" /></g>
    </>
  )
}

const Ear = ({ side }: { side: "L" | "R" }) => (
  <>
    <g data-part={`ear-${side}`}><g data-part={`twitch-${side}`}><Traced part={`ear${side}`} /></g></g>
    <g data-part={`tuft-${side}`}><Traced part={`tufts${side}`} /></g>
  </>
)

const Mouth = ({ clip }: { clip: string }) => (
  <>
    <g data-part="tongue"><path d="M604 580Q627 570 648 579Q652 616 626 620Q602 616 604 580Z" fill="#e5808b" /><path d="M626 584V602" {...LINE} stroke="#c4606e" strokeWidth="4" /></g>
    <path data-part="frown" d="M627 550V577M627 577Q602 590 563 605M627 577Q643 590 660 599" {...LINE} stroke={LIP} strokeWidth="7" />
    <path data-part="smile" d="M627 550V573M627 573Q607 594 572 586M627 573Q646 592 668 581" {...LINE} stroke={LIP} strokeWidth="7" />
    <g data-part="shout">
      <path d="M529 575Q622 552 715 571Q712 660 667 692Q622 704 577 692Q532 660 529 575Z" fill={POINT} />
      <path d="M710 594Q709 661 667 692Q622 704 577 692Q534 661 540 590Q553 658 588 681Q622 692 656 681Q692 658 710 594Z" fill="#8b817e" />
      <clipPath id={clip}><path d="M544 580Q591 602 627 573Q659 600 700 576Q697 651 659 677Q622 689 585 677Q547 651 544 580Z" /></clipPath>
      <g clipPath={`url(#${clip})`}>
        <path d="M530 560H710V700H530Z" fill="#e3a3a4" />
        <path d="M555 568H689Q686 645 653 663Q622 672 591 663Q558 645 555 568Z" fill="#4a1f2c" />
        <path d="M586 640Q603 615 625 622Q645 615 659 640Q659 668 622 671Q585 668 586 640Z" fill="#e0657a" />
        <path d="M625 627Q626 651 623 662" {...LINE} stroke="#bd4a61" strokeWidth="5" />
      </g>
      <path d="M580 672l3 -20l11 22ZM664 672l-3 -20l-11 22ZM561 583l6 17l9 -14ZM683 580l-6 17l-9 -14Z" fill={WHITE} />
    </g>
  </>
)

const whisker = ([x, y, u, v, s, t]: number[]) => `M${x} ${y}Q${u} ${v - 2} ${s} ${t - 2.6}L${s} ${t + 2.6}Q${u} ${v + 4} ${x} ${y}Z`
const WHISKERS = [[341, 581, 430, 535, 545, 544], [346, 641, 430, 575, 540, 561], [405, 677, 465, 605, 551, 575], [873, 573, 785, 538, 686, 543], [868, 630, 785, 572, 688, 560], [812, 664, 755, 600, 677, 574]].map(whisker).join("")
const BROW_WHISKERS = [[471, 237, 515, 290, 529, 357], [440, 298, 490, 320, 518, 366], [722, 300, 690, 320, 671, 363], [760, 336, 710, 342, 679, 374]].map(whisker).join("")

/** One foreleg. CSS points it at the paw and stretches it to reach, so a prop only has to say where the paws are. */
function Leg({ side, sleeve, tint }: { side: "left" | "right"; sleeve: Drawing["sleeve"]; tint: CSSProperties }) {
  const [color, shade] = sleeve ?? [POINT, POINT_SHADE]
  return (
    <g data-part={`leg-${side}`} style={tint}>
      <Scaled>
        <path d="M-50 -20Q-44 -62 0 -64Q44 -62 50 -20Q56 80 42 172H-42Q-56 80 -50 -20Z" style={{ fill: color }} />
        <path d="M-50 -20Q-56 80 -42 172H-16Q-34 80 -26 -50Q-46 -44 -50 -20Z" style={{ fill: shade }} />
        <path d={sleeve ? "M-48 126Q0 142 48 126L44 164Q0 178 -44 164Z" : "M46 54Q20 60 2 78Q28 76 49 68ZM45 98Q18 104 0 122Q28 120 47 112Z"} style={{ fill: shade }} />
      </Scaled>
    </g>
  )
}

const Toes = () => (
  <Scaled>
    <path d="M-50 -30Q-68 6 -52 34Q-36 48 -18 40Q0 52 18 40Q36 48 52 34Q68 6 50 -30Q0 -52 -50 -30Z" fill={POINT} />
    <path d="M-50 -30Q-68 6 -52 34Q-36 48 -18 40Q-38 12 -30 -38Q-44 -36 -50 -30Z" fill={POINT_SHADE} />
    <path d="M-17 20V40M18 20V40" {...LINE} stroke="#6f6664" strokeWidth="6" />
  </Scaled>
)

/** A foreleg stretched out in front of him, for naps. */
const Stretched = ({ at, turn }: { at: string; turn: number }) => (
  <g transform={`translate(${at}) rotate(${turn})`}>
    <path d="M0 -23Q64 -27 131 -16V16Q113 23 102 20L92 27L81 22L66 31L55 23L37 33L26 23L0 29Z" fill={POINT} />
    <path d="M52 -24Q58 -7 54 8Q65 -7 59 -24ZM70 -24Q76 -7 72 8Q83 -7 77 -24ZM88 -23Q94 -7 90 8Q101 -7 95 -22ZM106 -21Q112 -7 108 8Q119 -7 113 -20Z" fill="#857b78" />
    <g transform="translate(140 -1) rotate(-98)"><Toes /></g>
  </g>
)

/** The agent's cat, acting out what the agent is doing. `still` is for small pictures of him. */
export const Cat = memo(function Cat({
  look,
  mood,
  still = false,
  screaming = false,
  viewBox = "0 0 400 400",
  className,
}: {
  look: Look
  mood: Mood
  still?: boolean
  screaming?: boolean
  viewBox?: string
  className: string
}) {
  const id = useId()
  const wear = (slot: Slot) => {
    const worn = look[slot]
    const of: Drawing | undefined = worn && DRAWINGS[slot][worn.item]
    // A new key per item lets cat.css drop it onto him.
    return { of, key: worn?.item ?? "none", style: { "--tint": worn?.tint ?? of?.tint, "--dye": worn?.tint ? "100%" : "0%" } as CSSProperties }
  }
  const hat = wear("headwear")
  const eyes = wear("eyewear")
  const neck = wear("neckwear")
  const top = wear("clothing")
  const prop = wear("prop")
  const working = mood === "working"
  const busy = working && prop.of
  const undressed = !top.of
  const legs = working || (undressed && mood !== "idle")
  return (
    <svg viewBox={viewBox} aria-hidden data-cat data-mood={mood} data-prop={busy ? look.prop?.item : undefined} data-still={still || undefined} data-scream={screaming || undefined} className={`overflow-visible ${className}`}>
      <g data-part="cat">
        <g data-part="body">
          {busy && <g style={prop.style}>{busy.back}</g>}
          {undressed && <Scaled><path d="M150 1024Q160 850 246 740L560 700L770 740Q846 850 858 1024Z" fill={POINT} /><path d="M150 1024Q160 850 246 740L340 730Q246 850 236 1024Z" fill={POINT_SHADE} /></Scaled>}
          {(undressed || top.of?.bare) && <Scaled><Traced part="chest" /></Scaled>}
          <g key={`art-${top.key}`} data-don="clothing" style={top.style}>{top.of?.art}</g>
          <g key={`neck-${neck.key}`} data-don="neckwear" style={neck.style}>{neck.of?.art}</g>
          {/* His ruff stays behind his head, so that a tilt does not uncover the cut edge of a collar. */}
          <Scaled>
            <clipPath id={`${id}ruff`}><path d="M240 640H800V900H150V730Z" /></clipPath>
            <g clipPath={`url(#${id}ruff)`}><use href={`#${id}skull`} /></g>
          </Scaled>
          {undressed && mood === "idle" && <><Stretched at="312 332" turn={156} /><Stretched at="234 328" turn={158} /></>}
          <g data-part="head">
            <g key={`back-${hat.key}`} data-don="headwear" style={hat.style}>{hat.of?.back}</g>
            <Scaled>
              {!hat.of?.tucksEars && <><Ear side="L" /><Ear side="R" /></>}
              <Traced part="crown" />
              <g id={`${id}skull`}><Traced part="skull" /></g>
              <g data-part="face">
                <Traced part="face" />
                <g data-part="eyes">
                  <Eye shape={LEFT_EYE} part="eyeL" clip={`${id}l`} />
                  <Eye shape={RIGHT_EYE} part="eyeR" clip={`${id}r`} />
                </g>
                <Mouth clip={`${id}m`} />
                <Traced part="nose" />
                <path d={hat.of?.tucksEars ? WHISKERS : WHISKERS + BROW_WHISKERS} fill={WHITE} />
              </g>
            </Scaled>
            <g data-part="glasses" style={eyes.style}><g key={eyes.key} data-don="eyewear">{eyes.of?.art}</g></g>
            <g key={`hat-${hat.key}`} data-don="headwear" style={hat.style}>{hat.of?.art}</g>
          </g>
          <g data-part="on-ruff">
            <g key={`over-${top.key}`} data-don="clothing" style={top.style}>{top.of?.over}</g>
            <g key={`neck-over-${neck.key}`} data-don="neckwear" style={neck.style}>{neck.of?.over}</g>
          </g>
          {legs && <><Leg side="left" sleeve={top.of?.sleeve} tint={top.style} /><Leg side="right" sleeve={top.of?.sleeve} tint={top.style} /></>}
          {busy && (
            <g style={prop.style}>
              {busy.art}
              <g data-part="paw-left"><g data-part="held-left">{busy.left}</g></g>
              <g data-part="paw-right"><g data-part="held-right">{busy.right}</g></g>
              {busy.over}
            </g>
          )}
          {legs && <><g data-part="paw-left"><Toes /></g><g data-part="paw-right"><Toes /></g></>}
          {busy && <g style={prop.style}>{busy.front}</g>}
          {!still && <g data-part="snore" fill="currentColor"><path d="M312 82h24v7l-14 16h15v7h-27v-7l14-16h-12zM341 41h33v9l-20 22h20v9h-36v-9l20-22h-17z" /></g>}
        </g>
      </g>
    </svg>
  )
})
