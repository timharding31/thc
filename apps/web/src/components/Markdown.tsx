import { Button, Lightbox, LightboxTrigger, type LightboxPicture } from "@thc/ui"
import { Check, Copy, FileText } from "lucide-react"
import { Fragment, memo, useRef, useState, type ReactNode } from "react"
import ReactMarkdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"
import { splitBlocks, splitMedia } from "../lib/transcript"

function CodeBlock({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null)
  const [copied, setCopied] = useState(false)
  return (
    <div className="group relative">
      <pre ref={ref} className="overflow-x-auto rounded-md border border-line bg-subtle p-3.5 font-mono text-compact leading-5 text-fg">
        {children}
      </pre>
      <div className="absolute top-1 right-1 rounded-md bg-subtle opacity-0 group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Copy code"
          onClick={async () => {
            await navigator.clipboard.writeText(ref.current?.innerText ?? "")
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
        >
          {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
        </Button>
      </div>
    </div>
  )
}

const COMPONENTS: Components = {
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer" className="font-medium break-words text-brand-text underline decoration-line-strong underline-offset-3 hover:decoration-current">
      {children}
    </a>
  ),
  // Remote images are blocked by the page's security policy, so show a link instead.
  img: ({ src, alt }) => (
    <a href={typeof src === "string" ? src : undefined} target="_blank" rel="noreferrer" className="text-brand-text underline">
      {alt || "Image"}
    </a>
  ),
  h1: ({ children }) => <h2 className="mt-5 text-lg font-bold text-strong first:mt-0">{children}</h2>,
  h2: ({ children }) => <h3 className="mt-5 text-base font-bold text-strong first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-4 font-bold text-strong first:mt-0">{children}</h4>,
  ul: ({ children }) => <ul className="list-disc space-y-1 pl-5 marker:text-faint">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5 marker:text-faint">{children}</ol>,
  strong: ({ children }) => <strong className="font-semibold text-strong">{children}</strong>,
  blockquote: ({ children }) => <blockquote className="border-l-2 border-line-strong pl-3.5 text-dim">{children}</blockquote>,
  hr: () => <hr className="border-line" />,
  pre: CodeBlock,
  code: ({ children, className }) =>
    className || String(children).includes("\n") ? (
      <code>{children}</code>
    ) : (
      <code className="rounded-sm bg-wash px-1.5 py-0.5 font-mono text-code break-words text-strong">{children}</code>
    ),
  table: ({ children }) => (
    <div className="overflow-x-auto rounded-md border border-line">
      <table className="w-full text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border-b border-line bg-subtle px-3 py-2 text-left font-semibold text-dim">{children}</th>,
  td: ({ children }) => <td className="border-b border-line px-3 py-2 align-top">{children}</td>,
}

/** Extensions the API agrees to serve. */
const SERVED = /\.(png|jpe?g|webp|gif|pdf|md|txt|csv|json)$/i
const IMAGE = /\.(png|jpe?g|webp|gif)$/i
const FILE = "flex w-fit max-w-full items-center gap-2 rounded-md border border-line-strong bg-card px-3 py-2 text-sm font-medium text-strong"

export function isImageMedia(path: string): boolean {
  return IMAGE.test(path)
}

export function mediaUrl(path: string): string {
  return `/api/media?path=${encodeURIComponent(path)}`
}

export function mediaPictures(parts: ReturnType<typeof splitMedia>): {
  pictures: LightboxPicture[]
  indexes: ReadonlyMap<number, number>
} {
  const pictures: LightboxPicture[] = []
  const indexes = new Map<number, number>()
  parts.forEach((part, i) => {
    if (part.kind !== "media" || !isImageMedia(part.path)) return
    indexes.set(i, pictures.length)
    pictures.push({ src: mediaUrl(part.path), alt: part.path.split("/").at(-1) ?? part.path })
  })
  return { pictures, indexes }
}

export function Media({ path, lightboxIndex }: { path: string; lightboxIndex?: number }) {
  const [missing, setMissing] = useState(false)
  const name = path.split("/").at(-1) ?? path
  const url = mediaUrl(path)
  if (missing) return <p className="font-mono text-xs break-all text-faint">{path}</p>
  if (isImageMedia(path)) {
    const trigger = (
      <LightboxTrigger index={lightboxIndex ?? 0} className="w-fit">
        {imageRef => (
          <img
            ref={imageRef}
            src={url}
            alt={name}
            loading="lazy"
            onError={() => setMissing(true)}
            className="max-h-media rounded-lg border border-line"
          />
        )}
      </LightboxTrigger>
    )
    return lightboxIndex !== undefined ? trigger : <Lightbox pictures={[{ src: url, alt: name }]} label={name}>{trigger}</Lightbox>
  }
  const label = (
    <>
      <FileText className="size-4 shrink-0 text-dim" />
      <span className="min-w-0 truncate">{name}</span>
    </>
  )
  if (!SERVED.test(path)) return <span className={FILE}>{label}</span>
  return <a href={url} target="_blank" rel="noreferrer" className={`${FILE} hover:bg-wash`}>{label}</a>
}

const PLUGINS = [remarkGfm]
const Block = memo(function Block({ text }: { text: string }) {
  return <ReactMarkdown remarkPlugins={PLUGINS} components={COMPONENTS}>{text}</ReactMarkdown>
})

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  const parts = splitMedia(text)
  const { pictures, indexes } = mediaPictures(parts)
  const body = (
    <div className="space-y-3 text-reading leading-6.5 break-words">
      {parts.map((part, i) =>
        part.kind === "media" ? (
          <Media key={i} path={part.path} lightboxIndex={indexes.get(i)} />
        ) : (
          <Fragment key={i}>{splitBlocks(part.text).map((block, j) => <Block key={j} text={block} />)}</Fragment>
        ),
      )}
    </div>
  )
  return pictures.length > 0 ? <Lightbox pictures={pictures} label="Message images">{body}</Lightbox> : body
})
