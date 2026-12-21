import type { ButtonHTMLAttributes } from "react"

type Variant = "primary" | "outline" | "ghost" | "danger"
type Size = "sm" | "md" | "icon"

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    "bg-[var(--brand)] text-[color:var(--on-brand)] hover:bg-[var(--brand-hover)] active:scale-[0.98]",
  outline:
    "bg-[var(--card-elev)] text-[color:var(--fg-strong)] border border-[var(--line-strong)] hover:bg-[var(--bg-subtle)] active:scale-[0.98]",
  ghost:
    "bg-transparent text-[color:var(--fg-dim)] hover:bg-[var(--wash)] hover:text-[color:var(--fg-strong)] active:scale-[0.98]",
  danger:
    "bg-[var(--danger-bg)] text-[color:var(--danger)] border border-transparent hover:brightness-110 active:scale-[0.98]",
}

const SIZE_CLASSES: Record<Size, string> = {
  sm: "h-7 px-2.5 text-xs rounded-[8px]",
  md: "h-8.5 px-3.5 text-[13px] rounded-[10px]",
  icon: "h-7 w-7 p-0 rounded-[7px]",
}

export function Button({
  variant = "outline",
  size = "md",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
}) {
  return (
    <button
      type="button"
      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 font-semibold whitespace-nowrap transition-[transform,background-color,border-color,color] duration-120 ease-[var(--ease-snappy)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus)] disabled:cursor-not-allowed disabled:opacity-45 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    />
  )
}
