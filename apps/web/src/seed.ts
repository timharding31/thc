import type { InboxEntry, Persona, Thread } from "./types"

export const DEFAULT_PERSONAS: Persona[] = [
  {
    id: "hermes",
    name: "Hermes",
    role: "General coordinator",
    avatar: "/avatars/hermes-blue.jpg",
    defaultModel: "gemini-4-neon",
    systemPrompt: "",
    defaultAssumptions: ["American spelling", "Ask before outward actions"],
  },
  {
    id: "meals",
    name: "Meals",
    role: "Weekly meal planner",
    avatar: "/avatars/cooking-red.jpg",
    defaultModel: "gemini-4-neon",
    systemPrompt: "",
    defaultAssumptions: ["Mon–Thu (4 dinners)", "≤ 35 min"],
  },
  {
    id: "code",
    name: "Code",
    role: "Repos, specs & PRs",
    avatar: "/avatars/coding-mint-green.jpg",
    defaultModel: "gemini-4-neon",
    systemPrompt: "",
    defaultAssumptions: ["Open PRs only", "Run typecheck"],
  },
]

export const INITIAL_THREADS: Thread[] = [
  {
    id: "thr_meals_dec21",
    personaId: "meals",
    title: "Week of Dec 21 meal plan",
    model: "gemini-4-neon",
    updatedAt: "2m",
    messages: [
      {
        id: "m1",
        role: "user",
        text: "Draft Mon–Thu dinners under 30 minutes and prepare the grocery list.",
        timestamp: "9:39 AM",
      },
      {
        id: "m2",
        role: "assistant",
        text: "Drafted 4 dinners on the canvas to the right, reusing scallions across Monday and Thursday.",
        timestamp: "9:39 AM",
        tokens: 1420,
        assumptions: [
          { id: "a1", label: "Mon–Thu (4 dinners)", state: "applied" },
          { id: "a3", label: "≤ 30 min", state: "applied" },
        ],
        tools: [
          { id: "t1", tool: "read_file", preview: "meal-system/pantry.md", durationMs: 180, kind: "tool" },
          { id: "t2", tool: "meal_plan.draft", preview: "4 dinners · 14 grocery items", durationMs: 2140, kind: "tool" },
          { id: "t3", tool: "genui.confirm_card", preview: "call_8f3a · Zod valid", durationMs: 310, kind: "genui" },
        ],
        clarify: {
          templateBefore: "Before syncing the grocery list, confirm",
          slots: [
            {
              id: "c1",
              label: "cooking style",
              value: "Quick & cozy",
              choices: ["Quick & cozy", "Light & fresh", "Sheet-pan only", "Project cook"],
            },
            {
              id: "c2",
              label: "grocery store",
              value: null,
              choices: ["Trader Joe's", "Whole Foods", "Wegmans"],
            },
          ],
        },
      },
    ],
    canvas: {
      id: "meal-plan-dec21",
      title: "Week of Dec 21 — Meal Plan",
      rows: [
        {
          id: "mon",
          day: "MON",
          title: "Crispy Gochujang Salmon Bowls",
          meta: "25 min · 2 srv",
          altTitle: "Ginger Scallion Sea Bass",
          altMeta: "20 min · 2 srv",
        },
        {
          id: "tue",
          day: "TUE",
          title: "Sheet-Pan Lemon Herb Chicken",
          meta: "30 min · 4 srv",
          altTitle: "Miso Glazed Cod Bowls",
          altMeta: "25 min · 2 srv",
        },
        {
          id: "wed",
          day: "WED",
          title: "Charred Broccoli Ricotta Orecchiette",
          meta: "20 min · 2 srv",
          altTitle: "Crispy Gnocchi & Brown Butter Sage",
          altMeta: "18 min · 2 srv",
        },
        {
          id: "thu",
          day: "THU",
          title: "Miso Butter Udon with Jammy Eggs",
          meta: "15 min · 2 srv",
          altTitle: "Scallion Oil Noodles",
          altMeta: "15 min · 2 srv",
        },
      ],
    },
  },
  {
    id: "thr_code_thc",
    personaId: "code",
    title: "PR #103 — thc Phase 1",
    model: "gemini-4-neon",
    updatedAt: "6m",
    forkedFrom: "main",
    messages: [
      {
        id: "c1",
        role: "user",
        text: "Verify Base UI portal scoping across Tokyo Night and Porcelain + Navy, then push the branch.",
        timestamp: "9:34 AM",
      },
      {
        id: "c2",
        role: "assistant",
        text: "Typecheck and build passed. Base UI sheets and popovers mount inside ThemeRoot in both themes. Ready to push the feature branch.",
        timestamp: "9:35 AM",
        tokens: 980,
        tools: [
          { id: "ct1", tool: "terminal", preview: "pnpm typecheck && pnpm build", durationMs: 3420, kind: "tool" },
        ],
        approval: {
          id: "apr_1",
          command: "git push -u origin feat/thc-phase-1",
          reason: "Push branch to remote repository",
          status: "pending",
        },
      },
    ],
  },
  {
    id: "thr_hermes_lab",
    personaId: "hermes",
    title: "Lab status & hooks",
    model: "gemini-4-neon",
    updatedAt: "1h",
    messages: [
      {
        id: "h1",
        role: "user",
        text: "Check overnight backups and confirm outbound webhooks are wired.",
        timestamp: "8:40 AM",
      },
      {
        id: "h2",
        role: "assistant",
        text: "Overnight backup completed with 0 errors. Point hooks.outbound in ~/.hermes/config.yaml at /api/webhooks/hermes with a shared HMAC secret to route cron and Signal events into the Inbox tab.",
        timestamp: "8:40 AM",
      },
    ],
  },
]

export const INITIAL_INBOX: InboxEntry[] = [
  {
    id: "inb_1",
    bucket: "needs_you",
    personaId: "meals",
    title: "Week of Dec 21 meal plan",
    summary: "1 clarify blank open before grocery sync",
    source: "Meals · Clarify",
    timestamp: "2m",
    threadId: "thr_meals_dec21",
    kind: "clarify",
  },
  {
    id: "inb_2",
    bucket: "needs_you",
    personaId: "code",
    title: "Push feat/thc-phase-1",
    summary: "git push -u origin feat/thc-phase-1",
    source: "Code · Approval",
    timestamp: "6m",
    threadId: "thr_code_thc",
    kind: "approval",
  },
  {
    id: "inb_3",
    bucket: "worth_seeing",
    personaId: "hermes",
    title: "Overnight lab backup",
    summary: "Completed · 0 errors",
    source: "Cron webhook",
    timestamp: "3h",
    threadId: "thr_hermes_lab",
    kind: "webhook",
  },
]
