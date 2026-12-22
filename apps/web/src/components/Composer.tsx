import { useMutation } from "@tanstack/react-query"
import { Button, FileInput, GrowingTextarea } from "@thc/ui"
import { ArrowUp, FileText, Paperclip, Square, X } from "lucide-react"
import { useRef, useState, type Ref } from "react"
import { api } from "../lib/api"
import { useBootstrap, useMedia } from "../lib/hooks"
import { ErrorNote } from "./Bits"

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  placeholder,
  disabled = false,
  canSendEmpty = false,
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
  ref?: Ref<HTMLTextAreaElement>
}) {
  const touch = useMedia("(pointer: coarse)")
  const canAttach = useBootstrap().data?.uploads ?? false
  const picker = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<{ path: string; name: string }[]>([])
  const upload = useMutation({
    mutationFn: async (picked: File[]) => {
      for (const file of picked) {
        const { path } = await api.upload(file)
        setFiles(f => [...f, { path, name: file.name }])
      }
    },
  })
  const ready = !disabled && !upload.isPending && (Boolean(value.trim()) || files.length > 0 || canSendEmpty)
  const send = () => {
    onSend([value.trim(), ...files.map(f => `MEDIA:${f.path}`)].filter(Boolean).join("\n"))
    setFiles([])
  }
  return (
    <>
      {upload.error && <div className="mb-2"><ErrorNote error={upload.error} /></div>}
      {(files.length > 0 || upload.isPending) && (
        <ul aria-label="Attachments" className="mb-2 flex flex-wrap gap-1.5">
          {files.map(f => (
            <li key={f.path} className="flex max-w-full items-center gap-1.5 rounded-full border border-line-strong bg-card pl-3 text-compact text-strong">
              <FileText className="size-3.5 shrink-0 text-dim" />
              <span className="truncate">{f.name}</span>
              <Button size="icon" shape="pill" variant="ghost" aria-label={`Remove ${f.name}`} className="size-7!" onClick={() => setFiles(files.filter(x => x !== f))}>
                <X className="size-3.5" />
              </Button>
            </li>
          ))}
          {upload.isPending && <li role="status" className="animate-pulse px-2 py-1 text-compact text-dim">Uploading</li>}
        </ul>
      )}
      <form
        className={`flex items-end gap-2 rounded-3xl border border-line-strong bg-card py-1.5 pr-1.5 shadow-card focus-within:border-focus ${canAttach ? "pl-1.5" : "pl-4"}`}
        onSubmit={e => {
          e.preventDefault()
          if (ready) send()
        }}
      >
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
