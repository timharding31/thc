export interface PersonaPreset {
  id: string
  name: string
  role: string
  avatar: string
  defaultModel: string
  systemPrompt: string
  defaultAssumptions: string[]
}

export const PERSONAS: PersonaPreset[] = [
  {
    id: "hermes",
    name: "Hermes",
    role: "General coordinator",
    avatar: "/avatars/hermes-blue.jpg",
    defaultModel: "gemini-4-neon",
    systemPrompt:
      "You are Hermes, a personal coordinator. Act directly, keep replies concise, and ask for sign-off before outward-facing or destructive actions.",
    defaultAssumptions: ["American spelling", "Ask before outward actions"],
  },
  {
    id: "meals",
    name: "Meals",
    role: "Weekly meal planner & recipes",
    avatar: "/avatars/cooking-red.jpg",
    defaultModel: "gemini-4-neon",
    systemPrompt:
      "You are a meal-planning specialist. Prefer weeknight dinners under 35 minutes.",
    defaultAssumptions: ["Mon–Thu (4 dinners)", "≤ 35 min weeknights"],
  },
  {
    id: "code",
    name: "Code",
    role: "Repos, specs, PRs & review",
    avatar: "/avatars/coding-mint-green.jpg",
    defaultModel: "gemini-4-neon",
    systemPrompt:
      "You are a code specialist. Open PRs only (never merge or push to main). Verify changes with real typecheck/test output before reporting done.",
    defaultAssumptions: ["Open PRs only", "Run typecheck & tests"],
  },
]
