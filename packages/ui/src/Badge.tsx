import type { ReactNode } from "react"

type Tone = "brand" | "need" | "success" | "warning" | "purple" | "neutral"

const TONE_CLASSES: Record<Tone, string> = {
  brand: "bg-[var(--wash)] text-[var(--brand-text)]",
  need: "bg-[var(--need-bg)] text-[var(--need)]",
  success: "bg-[var(--success-bg)] text-[var(--success)]",
  warning: "bg-[var(--warning-bg)] text-[var(--warning)]",
  purple: "bg-[var(--purple-bg)] text-[var(--purple)]",
  neutral: "bg-[var(--bg-subtle)] text-[var(--fg-dim)] border border-[var(--line)]",
}

export function Badge({
  tone = "neutral",
  dot = false,
  className = "",
  children,
}: {
  tone?: Tone
  dot?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <span
      className={`inline-flex h-5.5 items-center gap-1.5 rounded-full px-2 text-[11px] font-semibold whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}
