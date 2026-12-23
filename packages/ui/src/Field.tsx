import { useLayoutEffect, useRef, type InputHTMLAttributes, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react"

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
  // In a sheet, a drag inside the text must not close the sheet and lose what was typed.
  return <textarea data-base-ui-swipe-ignore className={`${TEXTAREA_VARIANTS[variant]} ${TEXTAREA_TONES[tone]} ${className}`} {...props} />
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") ref(value)
  else if (ref) ref.current = value
}

/** Borderless text area that grows with its content, with optional inline ghost completion. */
export function GrowingTextarea({
  className = "",
  ghost = "",
  ghostActive = false,
  ref,
  onScroll,
  value,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { ghost?: string; ghostActive?: boolean; ref?: Ref<HTMLTextAreaElement> }) {
  const mirror = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const text = typeof value === "string" ? value : ""
  // The mirror mounts at the top, but the textarea may already be scrolled.
  useLayoutEffect(() => {
    if (mirror.current && box.current) mirror.current.scrollTop = box.current.scrollTop
  }, [ghost])
  return (
    <div className={`relative grid w-full min-w-0 ${className}`}>
      {ghost && (
        <div
          ref={mirror}
          aria-hidden="true"
          className="pointer-events-none col-start-1 row-start-1 max-h-[40dvh] overflow-hidden py-1 text-[15px] leading-6 whitespace-pre-wrap break-words pointer-coarse:text-base"
        >
          <span className="invisible">{text}</span>
          <span className={`transition-colors duration-120 ${ghostActive ? "text-brand-text" : "text-faint"}`}>{ghost}</span>
        </div>
      )}
      <textarea
        ref={node => {
          box.current = node
          assignRef(ref, node)
        }}
        rows={1}
        value={value}
        className="col-start-1 row-start-1 field-sizing-content max-h-[40dvh] w-full resize-none bg-transparent py-1 text-[15px] leading-6 text-strong outline-none placeholder:text-faint pointer-coarse:text-base"
        onScroll={e => {
          if (mirror.current) mirror.current.scrollTop = e.currentTarget.scrollTop
          onScroll?.(e)
        }}
        {...props}
      />
    </div>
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
