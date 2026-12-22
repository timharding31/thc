import type { InputHTMLAttributes, Ref, SelectHTMLAttributes, TextareaHTMLAttributes } from "react"

// 16px on touch screens, or iOS zooms the page on focus.
const FIELD =
  "w-full rounded-md border border-line-strong bg-bg text-strong placeholder:text-faint text-sm pointer-coarse:text-base focus-visible:border-focus focus-visible:outline-1 focus-visible:outline-focus disabled:opacity-50"

export function Input({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input className={`h-9 px-3 pointer-coarse:h-11 ${FIELD} ${className}`} {...props} />
}

export function Textarea({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return <textarea className={`resize-none px-3 py-2 ${FIELD} ${className}`} {...props} />
}

/** Borderless text area that grows with its content. */
export function GrowingTextarea({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return (
    <textarea
      rows={1}
      className={`field-sizing-content max-h-[40dvh] w-full resize-none bg-transparent text-[15px] leading-6 text-strong outline-none placeholder:text-faint pointer-coarse:text-base ${className}`}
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
