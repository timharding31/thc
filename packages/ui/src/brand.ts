export type ThemeId = "tokyo-night" | "hh-navy" | "hh-bottle" | "hh-tequila"

export const THEMES: { id: ThemeId; label: string; group: "Dark" | "@hh/brand" }[] = [
  { id: "tokyo-night", label: "Tokyo Night", group: "Dark" },
  { id: "hh-navy", label: "Porcelain + Navy", group: "@hh/brand" },
  { id: "hh-bottle", label: "Linen + Bottle", group: "@hh/brand" },
  { id: "hh-tequila", label: "Antique + Tequila", group: "@hh/brand" },
]
