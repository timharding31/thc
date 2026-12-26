import type { CSSProperties } from "react"
import type { ItemId } from "@thc/gen-ui/look"
import { dyed, LINE, Scaled, Traced, type Drawing } from "./parts"

/* Every garment is cut from one of the ten app icons. All of them share a pose, so any hat fits any coat. */

const GOLD = ["#f59f12", "#c97f1c", "#ffc04d"]
const CLOTH = ["#fcfbf7", "#cdd6df"]
const TWEED = ["#9e8c7b", "#7b6a5c", "#715f55", "#594b41", "#a69788"]
const HELMET_YELLOW = ["#f7ca32", "#eaaa29", "#fdde6b", "#cb851e", "#ad6a1d"]
const TEAM = ["#b3242c", "#931c25", "#4d1424", "#d44c51"]
const LEATHER = ["#8b512c", "#5e351a", "#734121", "#a66436"]
const NEON = ["#8b35d6", "#5f2c91"]

export const HEADWEAR: Record<ItemId<"headwear">, Drawing> = {
  wings: {
    label: "Winged helmet",
    tint: GOLD[0],
    tucksEars: true,
    back: <Scaled><Traced part="wingR" dye={GOLD} /></Scaled>,
    art: <Scaled><Traced part="helmet" dye={GOLD} /><g data-part="wing"><Traced part="wingL" dye={GOLD} /></g></Scaled>,
  },
  toque: { label: "Chef's hat", tint: CLOTH[0], art: <Scaled><g data-part="puff"><Traced part="toque" dye={CLOTH} /></g></Scaled> },
  flatcap: { label: "Flat cap", tint: TWEED[0], tucksEars: true, art: <Scaled><Traced part="flatcap" dye={TWEED} /></Scaled> },
  hardhat: {
    label: "Hard hat",
    tint: HELMET_YELLOW[0],
    tucksEars: true,
    art: <Scaled><Traced part="hardhat" dye={HELMET_YELLOW} /><circle data-part="lamp" cx="629" cy="289" r="34" fill="#fff" opacity="0.6" /></Scaled>,
  },
  gridiron: { label: "Football helmet", tint: TEAM[0], tucksEars: true, art: <Scaled><Traced part="gridiron" dye={TEAM} /></Scaled> },
  aviator: { label: "Flying helmet", tint: LEATHER[0], tucksEars: true, art: <Scaled><Traced part="aviator" dye={LEATHER} /></Scaled> },
  headphones: {
    label: "Headphones",
    tint: NEON[0],
    back: (
      <Scaled>
        <path d="M272 340C280 235 385 160 525 160C665 160 775 235 792 340" fill="none" stroke="#1c202b" strokeWidth="44" />
        <path d="M318 262C360 200 440 156 525 153C590 153 640 168 684 194" fill="none" stroke="#33333f" strokeWidth="16" />
        <Traced part="cupR" dye={NEON} />
      </Scaled>
    ),
    art: <Scaled><Traced part="cupL" dye={NEON} /></Scaled>,
  },
}

const FRAME = ["#20242f"]
const lenses = "M432 404Q510 388 582 410Q592 446 568 490Q520 512 462 502Q436 474 432 404ZM652 404Q720 390 778 404Q780 452 760 492Q720 508 674 502Q650 474 652 404Z"
export const EYEWEAR: Record<ItemId<"eyewear">, Drawing> = {
  glasses: {
    label: "Glasses",
    tint: FRAME[0],
    art: <Scaled><path d={lenses} fill="#fff" opacity="0.1" /><Traced part="glasses" dye={FRAME} /></Scaled>,
  },
  shades: {
    label: "Sunglasses",
    tint: "#a4561f",
    art: (
      <Scaled>
        <path d={lenses} fill="#2c1a13" opacity="0.93" />
        <path d="M470 402L520 398L476 492L452 480ZM690 400L728 396L692 498L672 492Z" fill="#fff" opacity="0.16" />
        <g style={{ "--dye": "100%" } as CSSProperties}><Traced part="glasses" dye={FRAME} /></g>
        <path d="M446 396L476 392M530 394L556 400M585 470L574 492M432 440L434 464M668 396L694 392M750 392L778 398M786 430L780 458" {...LINE} stroke="#542915" strokeWidth="13" strokeLinecap="butt" />
      </Scaled>
    ),
  },
}

const SCARLET = ["#d8373a", "#ab2b32"]
const SILK = ["#7d223b", "#64182f"]
const WOOL = ["#c44e32", "#9e3626"]
export const NECKWEAR: Record<ItemId<"neckwear">, Drawing> = {
  kerchief: { label: "Neckerchief", tint: SCARLET[0], art: <Scaled><Traced part="kerchief" dye={SCARLET} /></Scaled>, over: <Scaled><Traced part="kerchiefFront" dye={SCARLET} /></Scaled> },
  bowtie: { label: "Bow tie", tint: SILK[0], over: <Scaled><Traced part="bowtie" dye={SILK} /></Scaled> },
  scarf: { label: "Scarf", tint: WOOL[0], art: <Scaled><Traced part="scarf" dye={WOOL} /></Scaled> },
}

const VELVET = ["#1f4fd8", "#1a3ca4", "#15348f"]
const WHITES = ["#faf9f3", "#ccd4db", "#acb6c2"]
const FLEECE = ["#51555b", "#3b434b", "#323a42"]
const JACKET = ["#1f2124", "#121416", "#34363a", "#292a2d", "#0c0b09"]
const ARGYLE_GREEN = ["#296c42", "#1e513c", "#5d8e66", "#447356", "#8cac84"]
const BOMBER_NEON = ["#7e3aca", "#4b317d", "#6e45c5", "#694c9d"]
const HIVIS = ["#c1de4d", "#9cb53e"]
const KIT = ["#ae252c", "#751a26", "#561322"]
const CANVAS = ["#c18948", "#a26c39", "#d59f5e", "#ac7c46"]
const GABARDINE = ["#bc8c51", "#cc9c61", "#a5753e", "#956634"]
const sleeve = (dye: string[]): [string, string] => [dyed(dye[0], dye[0]), dyed(dye[1], dye[0])]
const clasp = <Scaled><Traced part="clasp" /></Scaled>
export const CLOTHING: Record<ItemId<"clothing">, Drawing> = {
  cape: { label: "Cape", tint: VELVET[0], bare: true, art: <Scaled><Traced part="cape" dye={VELVET} /></Scaled>, over: clasp },
  chef: { label: "Chef's coat", tint: WHITES[0], sleeve: sleeve(WHITES), art: <Scaled><Traced part="chefcoat" dye={WHITES} /></Scaled> },
  hoodie: { label: "Hoodie", tint: FLEECE[0], sleeve: sleeve(FLEECE), art: <Scaled><Traced part="hoodie" dye={FLEECE} /></Scaled> },
  argyle: { label: "Argyle vest", tint: ARGYLE_GREEN[0], art: <Scaled><Traced part="argyle" dye={ARGYLE_GREEN} /></Scaled> },
  tuxedo: { label: "Tuxedo", tint: JACKET[0], sleeve: sleeve(JACKET), art: <Scaled><Traced part="tuxedo" dye={JACKET} /></Scaled> },
  hivis: { label: "Safety vest", tint: HIVIS[0], art: <Scaled><Traced part="hivis" dye={HIVIS} /></Scaled> },
  jersey: { label: "Team colors", tint: KIT[0], art: <Scaled><Traced part="jersey" dye={KIT} /></Scaled>, over: clasp },
  bomber: { label: "Neon jacket", tint: BOMBER_NEON[0], sleeve: ["#3b3a46", "#1d212c"], art: <Scaled><Traced part="bomber" dye={BOMBER_NEON} /></Scaled> },
  chore: { label: "Chore coat", tint: CANVAS[0], sleeve: sleeve(CANVAS), art: <Scaled><Traced part="chore" dye={CANVAS} /></Scaled> },
  trench: { label: "Trench coat", tint: GABARDINE[0], sleeve: sleeve(GABARDINE), art: <Scaled><Traced part="trench" dye={GABARDINE} /></Scaled> },
}
