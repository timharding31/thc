import type { ButtonHTMLAttributes, Ref } from "react"

type Variant = "primary" | "outline" | "ghost" | "danger"
type Size = "sm" | "md" | "icon"
type Shape = "default" | "pill"

const VARIANTS: Record<Variant, string> = {
  primary: "bg-brand text-on-brand hover:bg-brand-hover",
  outline: "border border-line-strong bg-raised text-strong hover:bg-wash",
  ghost: "text-dim hover:bg-wash hover:text-strong",
  danger: "bg-danger-bg text-danger hover:brightness-110",
}

/** Touch screens get 40px targets; pointers get the compact size. */
const SIZES: Record<Size, string> = {
  sm: "h-8 rounded-[9px] px-3 text-[13px] pointer-coarse:h-10",
  md: "h-9 rounded-md px-3.5 text-sm pointer-coarse:h-11",
  icon: "size-8 rounded-[9px] pointer-coarse:size-10",
}

const SHAPES: Record<Shape, string> = {
  default: "",
  pill: "rounded-full",
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  shape?: Shape
  ref?: Ref<HTMLButtonElement>
}

export function Button({ variant = "outline", size = "md", shape = "default", className = "", ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 font-semibold whitespace-nowrap transition-[scale,background-color,color] duration-120 ease-snappy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 ${VARIANTS[variant]} ${SIZES[size]} ${SHAPES[shape]} ${className}`}
      {...props}
    />
  )
}

/** A whole row or tile that acts as one button. The caller supplies the look. */
export function Pressable({ className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      type="button"
      className={`cursor-pointer text-left transition-[scale,background-color,border-color] duration-120 ease-snappy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[0.985] disabled:pointer-events-none ${className}`}
      {...props}
    />
  )
}
