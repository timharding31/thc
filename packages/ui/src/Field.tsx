import type { InputHTMLAttributes, Ref, SelectHTMLAttributes, TextareaHTMLAttributes } from "react"

// 16px on touch screens, or iOS zooms the page on focus.
const FIELD =
  "w-full rounded-md border border-line-strong bg-bg text-strong placeholder:text-faint text-sm pointer-coarse:text-base focus-visible:border-focus focus-visible:outline-1 focus-visible:outline-focus disabled:opacity-50"

export function Input({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input className={`h-9 px-3 pointer-coarse:h-11 ${FIELD} ${className}`} {...props} />
}

type TextareaVariant = "default" | "inline"
type TextareaTone = "default" | "warning"

const TEXTAREA_VARIANTS: Record<TextareaVariant, string> = {
  default: `resize-none px-3 py-2 ${FIELD}`,
  inline:
    "w-full field-sizing-content min-h-0 resize-none rounded-sm border border-transparent bg-transparent px-2 py-1 text-sm text-strong placeholder:text-faint pointer-coarse:text-base hover:bg-wash focus-visible:border-focus focus-visible:bg-bg focus-visible:outline-1 focus-visible:outline-focus disabled:opacity-50",
}

const TEXTAREA_TONES: Record<TextareaTone, string> = {
  default: "",
  warning: "text-warning",
}

export function Textarea({
  variant = "default",
  tone = "default",
  className = "",
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { variant?: TextareaVariant; tone?: TextareaTone; ref?: Ref<HTMLTextAreaElement> }) {
  return <textarea className={`${TEXTAREA_VARIANTS[variant]} ${TEXTAREA_TONES[tone]} ${className}`} {...props} />
}

/** Borderless text area that grows with its content. */
export function GrowingTextarea({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return (
    <textarea
      rows={1}
      className={`field-sizing-content max-h-[40dvh] w-full resize-none bg-transparent py-1 text-[15px] leading-6 text-strong outline-none placeholder:text-faint pointer-coarse:text-base ${className}`}
      {...props}
    />
  )
}

export function Select({ className = "", ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`h-9 px-2.5 pointer-coarse:h-11 ${FIELD} ${className}`} {...props} />
}

export function Checkbox({ className = "", ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  return <input type="checkbox" className={`size-4.5 shrink-0 cursor-pointer accent-brand ${className}`} {...props} />
}

/** Opens the system file picker. It has no look of its own: a button clicks it. */
export function FileInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "hidden"> & { ref?: Ref<HTMLInputElement> }) {
  return <input type="file" hidden {...props} />
}
