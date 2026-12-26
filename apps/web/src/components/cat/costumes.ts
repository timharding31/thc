import type { Look } from "@thc/gen-ui/look"

/** Whole looks to start from. They are the ten app icons that the art comes from. */
export const COSTUMES: { name: string; look: Look }[] = [
  { name: "Messenger", look: { color: "#2f62d9", headwear: { item: "wings" }, clothing: { item: "cape" }, prop: { item: "quill" } } },
  { name: "Chef", look: { color: "#c93636", headwear: { item: "toque" }, neckwear: { item: "kerchief" }, clothing: { item: "chef" }, prop: { item: "bowl" } } },
  { name: "Coder", look: { color: "#2fae80", eyewear: { item: "glasses" }, clothing: { item: "hoodie" }, prop: { item: "keyboard" } } },
  { name: "Golfer", look: { color: "#2f6b48", headwear: { item: "flatcap" }, clothing: { item: "argyle" }, prop: { item: "club" } } },
  { name: "Electrician", look: { color: "#f0705a", headwear: { item: "hardhat" }, clothing: { item: "hivis" }, prop: { item: "bulb" } } },
  { name: "DJ", look: { color: "#6d3bd1", headwear: { item: "headphones" }, clothing: { item: "bomber" }, prop: { item: "decks" } } },
  { name: "Quarterback", look: { color: "#d9702b", headwear: { item: "gridiron" }, clothing: { item: "jersey" }, prop: { item: "football" } } },
  { name: "Pilot", look: { color: "#3f93d6", headwear: { item: "aviator" }, neckwear: { item: "scarf" }, clothing: { item: "trench" }, prop: { item: "plane" } } },
  { name: "Shopper", look: { color: "#1f8a8a", eyewear: { item: "shades" }, clothing: { item: "chore" }, prop: { item: "bag" } } },
  { name: "Date night", look: { color: "#8a1f45", neckwear: { item: "bowtie" }, clothing: { item: "tuxedo" }, prop: { item: "wine" } } },
]
