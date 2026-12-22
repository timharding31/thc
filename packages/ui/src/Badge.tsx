import type { ReactNode } from "react"

export type Tone = "brand" | "need" | "success" | "warning" | "danger" | "purple" | "neutral"

const TONES: Record<Tone, string> = {
  brand: "bg-wash text-brand-text",
  need: "bg-need-bg text-need",
  success: "bg-success-bg text-success",
  warning: "bg-warning-bg text-warning",
  danger: "bg-danger-bg text-danger",
  purple: "bg-purple-bg text-purple",
  neutral: "border border-line bg-subtle text-dim",
}

export function Badge({ tone = "neutral", className = "", children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <span className={`inline-flex h-5.5 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-semibold whitespace-nowrap ${TONES[tone]} ${className}`}>
      {children}
    </span>
  )
}
