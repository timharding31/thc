import { z } from "zod"

/** What the cat can wear. The API checks looks against these lists, and the web app has one drawing for each id. */
export const WARDROBE = {
  headwear: ["wings", "toque", "flatcap", "hardhat", "gridiron", "aviator", "headphones"],
  eyewear: ["glasses", "shades"],
  neckwear: ["kerchief", "bowtie", "scarf"],
  clothing: ["cape", "chef", "hoodie", "argyle", "tuxedo", "hivis", "jersey", "bomber", "chore", "trench"],
  prop: ["bowl", "keyboard", "quill", "club", "bulb", "decks", "football", "plane", "wine", "bag", "yarn"],
} as const
export type Slot = keyof typeof WARDROBE
export type ItemId<S extends Slot = Slot> = (typeof WARDROBE)[S][number]
export const SLOTS = Object.keys(WARDROBE) as Slot[]

const hex = z.string().regex(/^#[0-9a-f]{6}$/i)
const worn = <const T extends readonly [string, ...string[]]>(items: T) => z.strictObject({ item: z.enum(items), tint: hex.optional() }).optional()

export const lookSchema = z.strictObject({
  /** The agent's theme color. */
  color: hex,
  headwear: worn(WARDROBE.headwear),
  eyewear: worn(WARDROBE.eyewear),
  neckwear: worn(WARDROBE.neckwear),
  clothing: worn(WARDROBE.clothing),
  prop: worn(WARDROBE.prop),
})
export type Look = z.infer<typeof lookSchema>
