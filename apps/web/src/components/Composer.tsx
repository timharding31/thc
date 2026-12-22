import { Button, GrowingTextarea } from "@thc/ui"
import { ArrowUp, Square } from "lucide-react"
import type { ReactNode, Ref } from "react"
import { useMedia } from "../lib/hooks"

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  placeholder,
  disabled = false,
  canSendEmpty = false,
  aside,
  ref,
}: {
  value: string
  onChange: (value: string) => void
  onSend: () => void
  onStop?: () => void
  placeholder: string
  disabled?: boolean
  /** Canvas edits can be sent without a message. */
  canSendEmpty?: boolean
  aside?: ReactNode
  ref?: Ref<HTMLTextAreaElement>
}) {
  const touch = useMedia("(pointer: coarse)")
  const ready = !disabled && (Boolean(value.trim()) || canSendEmpty)
  return (
    <form
      className="flex items-end gap-2 rounded-3xl border border-line-strong bg-card py-1.5 pr-1.5 pl-4 shadow-card focus-within:border-focus"
      onSubmit={e => {
        e.preventDefault()
        if (ready) onSend()
      }}
    >
      <GrowingTextarea
        ref={ref}
        value={value}
        aria-label={placeholder}
        placeholder={placeholder}
        enterKeyHint={touch ? "enter" : "send"}
        className="self-center"
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => {
          if (e.key !== "Enter" || e.shiftKey || touch || e.nativeEvent.isComposing) return
          e.preventDefault()
          if (ready) onSend()
        }}
      />
      {aside}
      {onStop && (
        <Button size="icon" shape="pill" aria-label="Stop" onClick={onStop}>
          <Square className="size-3 fill-current" />
        </Button>
      )}
      {(!onStop || ready) && (
        <Button type="submit" size="icon" shape="pill" variant="primary" aria-label={onStop ? "Steer" : "Send"} disabled={!ready}>
          <ArrowUp className="size-4.5" />
        </Button>
      )}
    </form>
  )
}
