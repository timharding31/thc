import { useMutation } from "@tanstack/react-query"
import { Button, FileInput, GrowingTextarea, Lightbox, LightboxTrigger, Pressable, type LightboxPicture } from "@thc/ui"
import { ArrowUp, FileText, Paperclip, Square, X } from "lucide-react"
import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react"
import { api, type ContextMessage } from "../lib/api"
import { classifySwipe, useAutocomplete } from "../lib/autocomplete"
import { useBootstrap, useMedia } from "../lib/hooks"
import { ErrorNote } from "./Bits"

const NO_CONTEXT: ContextMessage[] = []
const NO_FILES: File[] = []
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif)$/i

export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || IMAGE_EXT.test(file.name)
}

const blobCache = new Map<File, { url: string; refs: number; timer?: ReturnType<typeof setTimeout> }>()

function getBlobUrl(file: File): string {
  let entry = blobCache.get(file)
  if (!entry) {
    entry = { url: URL.createObjectURL(file), refs: 0 }
    blobCache.set(file, entry)
  }
  if (entry.timer) {
    clearTimeout(entry.timer)
    entry.timer = undefined
  }
  return entry.url
}

function useObjectUrls(files: readonly File[]): ReadonlyMap<File, string> {
  const urls = useMemo(() => {
    const next = new Map<File, string>()
    for (const file of files) {
      if (isImageFile(file)) next.set(file, getBlobUrl(file))
    }
    return next
  }, [files])

  useEffect(() => {
    const tracked = [...urls.keys()]
    for (const file of tracked) {
      const entry = blobCache.get(file)
      if (!entry) continue
      if (entry.timer) {
        clearTimeout(entry.timer)
        entry.timer = undefined
      }
      entry.refs += 1
    }
    return () => {
      for (const file of tracked) {
        const entry = blobCache.get(file)
        if (!entry) continue
        entry.refs -= 1
        if (entry.refs <= 0) {
          entry.timer = setTimeout(() => {
            if (entry.refs <= 0) {
              URL.revokeObjectURL(entry.url)
              blobCache.delete(file)
            }
          }, 0)
        }
      }
    }
  }, [urls])

  return urls
}

function assignRef<T>(ref: Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node)
  else if (ref) ref.current = node
}

function FileAttachment({ name, disabled = false, onRemove }: { name: string; disabled?: boolean; onRemove: () => void }) {
  return (
    <li className="flex max-w-full items-center gap-1.5 rounded-full border border-line-strong bg-card pl-3 text-compact text-strong">
      <FileText className="size-3.5 shrink-0 text-dim" />
      <span className="truncate">{name}</span>
      <Button size="icon" shape="pill" variant="ghost" aria-label={`Remove ${name}`} disabled={disabled} className="size-7!" onClick={onRemove}>
        <X className="size-3.5" />
      </Button>
    </li>
  )
}

function ImageAttachment({
  name,
  src,
  index,
  disabled = false,
  onError,
  onRemove,
}: {
  name: string
  src: string
  index: number
  disabled?: boolean
  onError: () => void
  onRemove: () => void
}) {
  return (
    <li className="relative shrink-0">
      <LightboxTrigger index={index} cropped className="size-18">
        {imageRef => (
          <img
            ref={imageRef}
            src={src}
            alt={name}
            onError={onError}
            className="size-full rounded-lg border border-line-strong bg-subtle object-cover"
          />
        )}
      </LightboxTrigger>
      <span className="sr-only">{name}</span>
      <Pressable
        aria-label={`Remove ${name}`}
        disabled={disabled}
        onClick={onRemove}
        className="absolute -top-1.5 -right-1.5 grid size-5.5 place-items-center rounded-full border border-line-strong bg-popover text-strong shadow-card hover:bg-wash disabled:opacity-45"
      >
        <X className="size-3" />
      </Pressable>
    </li>
  )
}

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  placeholder,
  disabled = false,
  canSendEmpty = false,
  context = NO_CONTEXT,
  personaName,
  held = NO_FILES,
  onRemoveHeld,
  perch,
  ghost: scripted,
  ref,
}: {
  value: string
  onChange: (value: string) => void
  /** Gets the trimmed message, with one MEDIA: line per attached file. */
  onSend: (text: string) => void
  onStop?: () => void
  placeholder: string
  disabled?: boolean
  /** Canvas edits can be sent without a message. */
  canSendEmpty?: boolean
  context?: ContextMessage[]
  personaName?: string
  /** Files that are not uploaded yet. The parent uploads them when the user sends, and sets `disabled` meanwhile. */
  held?: File[]
  onRemoveHeld?: (file: File) => void
  /** Sits on the top edge of the message box, at the right. */
  perch?: ReactNode
  /** Shown in place of the autocomplete's own suggestion. */
  ghost?: string
  ref?: Ref<HTMLTextAreaElement>
}) {
  const touch = useMedia("(pointer: coarse)")
  const boot = useBootstrap().data
  const canAttach = boot?.uploads ?? false
  const canComplete = boot?.complete ?? false
  const picker = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const [focused, setFocused] = useState(false)
  const [atEnd, setAtEnd] = useState(true)
  const [swiping, setSwiping] = useState(false)
  const [files, setFiles] = useState<{ path: string; name: string; file: File }[]>([])
  const [broken, setBroken] = useState<ReadonlySet<File>>(() => new Set())
  const upload = useMutation({
    mutationFn: async (picked: File[]) => {
      for (const file of picked) {
        const { path } = await api.upload(file)
        setFiles(f => [...f, { path, name: file.name, file }])
      }
    },
  })
  const allFiles = useMemo(() => [...files.map(f => f.file), ...held], [files, held])
  const previewUrls = useObjectUrls(allFiles)
  const markBroken = (file: File) => setBroken(prev => new Set(prev).add(file))

  const items = [
    ...files.map(f => ({ key: f.path, name: f.name, file: f.file, disabled: false, onRemove: () => setFiles(files.filter(x => x !== f)) })),
    ...held.map((f, i) => ({ key: `held-${i}-${f.name}`, name: f.name, file: f, disabled, onRemove: () => onRemoveHeld?.(f) })),
  ]
  const pictures: LightboxPicture[] = []
  const pictureIndex = new Map<File, number>()
  for (const item of items) {
    const src = previewUrls.get(item.file)
    if (src && !broken.has(item.file)) {
      pictureIndex.set(item.file, pictures.length)
      pictures.push({ src, alt: item.name })
    }
  }

  const { ghost: suggested, clear, dismiss } = useAutocomplete({
    value,
    enabled: canComplete && !disabled,
    active: focused && atEnd,
    context,
    personaName,
  })
  const ghost = scripted ?? suggested

  const syncCaret = (el: HTMLTextAreaElement) => {
    setAtEnd(el.selectionStart === el.value.length && el.selectionEnd === el.value.length)
  }

  const accept = () => {
    if (!ghost) return
    const next = value + ghost
    onChange(next)
    clear()
    setAtEnd(true)
    if (touch && "vibrate" in navigator) navigator.vibrate(10)
    requestAnimationFrame(() => {
      const el = box.current
      if (!el) return
      el.focus()
      el.setSelectionRange(next.length, next.length)
    })
  }

  const ready = !disabled && !upload.isPending && (Boolean(value.trim()) || files.length > 0 || held.length > 0 || canSendEmpty)
  const sendingHeld = disabled && held.length > 0
  const send = () => {
    clear()
    onSend([value.trim(), ...files.map(f => `MEDIA:${f.path}`)].filter(Boolean).join("\n"))
    setFiles([])
  }

  const attachmentList = (
    <ul aria-label="Attachments" className={`mb-2 flex flex-wrap items-end gap-2 pt-1.5 ${perch && onStop ? "pr-32" : ""}`}>
      {items.map(item => {
        const idx = pictureIndex.get(item.file)
        const src = idx !== undefined ? previewUrls.get(item.file) : undefined
        return src !== undefined && idx !== undefined ? (
          <ImageAttachment
            key={item.key}
            name={item.name}
            src={src}
            index={idx}
            disabled={item.disabled}
            onError={() => markBroken(item.file)}
            onRemove={item.onRemove}
          />
        ) : (
          <FileAttachment key={item.key} name={item.name} disabled={item.disabled} onRemove={item.onRemove} />
        )
      })}
      {(upload.isPending || sendingHeld) && <li role="status" className="animate-pulse px-2 py-1 text-compact text-dim">Uploading</li>}
    </ul>
  )

  return (
    <>
      {upload.error && <div className="mb-2"><ErrorNote error={upload.error} /></div>}
      {(items.length > 0 || upload.isPending) && (
        pictures.length > 0 ? <Lightbox pictures={pictures} label="Attached images">{attachmentList}</Lightbox> : attachmentList
      )}
      <form
        className={`relative flex items-end gap-2 rounded-3xl border border-line-strong bg-card py-1.5 pr-1.5 shadow-card focus-within:border-focus ${canAttach ? "pl-1.5" : "pl-4"}`}
        onSubmit={e => {
          e.preventDefault()
          if (ready) send()
        }}
        onTouchStart={e => {
          if (!ghost || e.touches.length !== 1) return
          swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
        }}
        onTouchMove={e => {
          if (!swipe.current || e.touches.length !== 1) return
          const dx = e.touches[0].clientX - swipe.current.x
          const dy = e.touches[0].clientY - swipe.current.y
          if (dx > 16 && dx > Math.abs(dy) * 1.3) setSwiping(true)
          else if (Math.abs(dy) > 16) {
            swipe.current = null
            setSwiping(false)
          }
        }}
        onTouchEnd={e => {
          const start = swipe.current
          swipe.current = null
          setSwiping(false)
          if (!start || !ghost || e.changedTouches.length !== 1) return
          const dx = e.changedTouches[0].clientX - start.x
          const dy = e.changedTouches[0].clientY - start.y
          const action = classifySwipe(dx, dy)
          if (action === "accept") {
            e.preventDefault()
            accept()
          } else if (action === "dismiss") {
            dismiss()
          }
        }}
        onTouchCancel={() => {
          swipe.current = null
          setSwiping(false)
        }}
      >
        {perch && <div data-cat-stage className="pointer-events-none absolute right-6 bottom-full mb-px size-24">{perch}</div>}
        {canAttach && (
          <>
            <FileInput
              ref={picker}
              multiple
              onChange={e => {
                upload.mutate([...(e.target.files ?? [])])
                // Lets the same file be picked again after it is removed.
                e.target.value = ""
              }}
            />
            <Button size="icon" shape="pill" variant="ghost" aria-label="Attach files" disabled={upload.isPending} onClick={() => picker.current?.click()}>
              <Paperclip className="size-4.5" />
            </Button>
          </>
        )}
        <GrowingTextarea
          ref={node => {
            box.current = node
            assignRef(ref, node)
          }}
          value={value}
          // Sending clears the draft, so text typed during the upload would be lost.
          readOnly={sendingHeld}
          ghost={ghost}
          ghostActive={swiping}
          aria-label={placeholder}
          placeholder={placeholder}
          enterKeyHint={touch ? "enter" : "send"}
          className="self-center"
          onFocus={e => {
            setFocused(true)
            syncCaret(e.currentTarget)
          }}
          onBlur={() => {
            setFocused(false)
            swipe.current = null
            setSwiping(false)
          }}
          onSelect={e => syncCaret(e.currentTarget)}
          onChange={e => {
            onChange(e.target.value)
            syncCaret(e.currentTarget)
          }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return
            if (ghost && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
              if (e.key === "Tab" || (e.key === "ArrowRight" && atEnd)) {
                e.preventDefault()
                accept()
                return
              }
              if (e.key === "Escape") {
                e.preventDefault()
                dismiss()
                return
              }
            }
            if (e.key !== "Enter" || e.shiftKey || touch) return
            e.preventDefault()
            if (ready) send()
          }}
        />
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
    </>
  )
}
