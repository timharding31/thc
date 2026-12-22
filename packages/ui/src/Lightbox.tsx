import * as Ramka from "@ramka/react/lightbox"
import { ChevronLeft, ChevronRight, X } from "lucide-react"
import { useEffect, useState, type ImgHTMLAttributes, type ReactNode } from "react"
import { usePortalContainer } from "./PortalRoot"

/** One picture the lightbox shows. */
export interface LightboxPicture {
  src: string
  srcSet?: string
  sizes?: string
  width?: number
  height?: number
  alt: string
  caption?: ReactNode
  /** A small rendition for the thumbnail strip. */
  thumb?: string
}

const CONTROL =
  "grid size-11 place-items-center rounded-full bg-lightbox-control text-lightbox-fg transition-colors hover:bg-lightbox-control-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lightbox-fg data-disabled:pointer-events-none data-disabled:opacity-0"

/** Full-screen image viewer (ramka's lightbox) with morph, swipe, zoom and pull-down to close. */
export function Lightbox({
  pictures,
  label,
  thumbnails = false,
  children,
}: {
  pictures: readonly LightboxPicture[]
  /** Accessible name for the viewer, e.g. "Attached images". */
  label: string
  /** A strip of every picture under the viewer. */
  thumbnails?: boolean
  /** Page content holding one or more `LightboxImage` or `LightboxTrigger` elements. */
  children: ReactNode
}) {
  const many = pictures.length > 1
  const [open, setOpen] = useState(false)
  const container = usePortalContainer()

  // Escape closes the lightbox only, never a sheet or palette beneath it.
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.stopPropagation()
      setOpen(false)
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [open])

  return (
    <Ramka.Root count={pictures.length} open={open} onOpenChange={setOpen}>
      {children}
      <Ramka.Portal container={container}>
        <Ramka.Backdrop className="fixed inset-0 z-50 bg-lightbox opacity-[calc(1-var(--lightbox-pull-progress,0))]" />
        <Ramka.Content
          aria-label={label}
          className="fixed inset-0 z-50 flex flex-col text-lightbox-fg outline-none"
        >
          <Ramka.Stage className="relative min-h-0 flex-1 overflow-hidden">
            <Ramka.Slides
              aria-label={label}
              aria-roledescription="carousel"
              className="flex h-full"
            >
              {pictures.map((picture, i) => (
                <Ramka.Slide
                  key={`${picture.src}-${i}`}
                  className="h-full min-w-full flex-[0_0_100%] p-4 sm:p-12"
                >
                  <Ramka.Item
                    index={i}
                    caption={picture.caption}
                    aria-roledescription="slide"
                    aria-label={`${i + 1} of ${pictures.length}`}
                    className="size-full"
                  >
                    <Ramka.Zoom className="size-full">
                      <Ramka.Media width={picture.width} height={picture.height}>
                        <img
                          src={picture.src}
                          srcSet={picture.srcSet}
                          sizes={picture.sizes}
                          width={picture.width}
                          height={picture.height}
                          alt={picture.alt}
                          className="object-contain"
                        />
                      </Ramka.Media>
                    </Ramka.Zoom>
                  </Ramka.Item>
                </Ramka.Slide>
              ))}
            </Ramka.Slides>
            {many && (
              <>
                <Ramka.Previous
                  aria-label="Previous picture"
                  className={`${CONTROL} absolute top-1/2 left-3 -translate-y-1/2 max-sm:hidden`}
                >
                  <ChevronLeft aria-hidden className="size-5" />
                </Ramka.Previous>
                <Ramka.Next
                  aria-label="Next picture"
                  className={`${CONTROL} absolute top-1/2 right-3 -translate-y-1/2 max-sm:hidden`}
                >
                  <ChevronRight aria-hidden className="size-5" />
                </Ramka.Next>
              </>
            )}
          </Ramka.Stage>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
            {many ? <Ramka.Counter className="px-2 text-sm tabular-nums" /> : <span />}
            <Ramka.Close aria-label="Close" className={`${CONTROL} pointer-events-auto`}>
              <X aria-hidden className="size-5" />
            </Ramka.Close>
          </div>
          <Ramka.Caption className="px-4 pb-3 text-center text-sm empty:hidden" />
          {thumbnails && many && (
            <Ramka.ThumbnailGroup
              aria-label="Pictures"
              className="flex justify-center gap-2 overflow-x-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
            >
              {pictures.map((picture, i) => (
                <Ramka.Thumbnail
                  key={`${picture.src}-${i}`}
                  index={i}
                  aria-label={`Picture ${i + 1}`}
                  className="size-14 shrink-0 overflow-hidden rounded-md opacity-60 transition-opacity hover:opacity-90 data-active:opacity-100 data-active:outline-2 data-active:outline-lightbox-fg"
                >
                  <img
                    src={picture.thumb ?? picture.src}
                    alt=""
                    className="size-full object-cover"
                  />
                </Ramka.Thumbnail>
              ))}
            </Ramka.ThumbnailGroup>
          )}
        </Ramka.Content>
      </Ramka.Portal>
    </Ramka.Root>
  )
}

/** A trigger around anything holding the picture; `imageRef` marks the img for the open morph. */
export function LightboxTrigger({
  index,
  cropped = false,
  className = "",
  children,
}: {
  index: number
  /** A crop of a picture of another shape: the morph crossfades the two. */
  cropped?: boolean
  className?: string
  children: (imageRef: (node: HTMLImageElement | null) => void) => ReactNode
}) {
  return (
    <Ramka.Trigger
      index={index}
      crossfade={cropped ? "both" : undefined}
      className={`block cursor-zoom-in outline-offset-2 focus-visible:outline-2 focus-visible:outline-focus ${className}`}
    >
      {({ imageRef }) => children(imageRef)}
    </Ramka.Trigger>
  )
}

/** One picture on the page that opens the lightbox at `index`; its pixels bridge the morph. */
export function LightboxImage({
  index,
  triggerClassName,
  cropped,
  alt,
  ...img
}: Omit<ImgHTMLAttributes<HTMLImageElement>, "alt"> & {
  index: number
  alt: string
  /** Layout classes on the trigger button wrapping the picture. */
  triggerClassName?: string
  cropped?: boolean
}) {
  return (
    <LightboxTrigger index={index} cropped={cropped} className={triggerClassName}>
      {imageRef => <img ref={imageRef} alt={alt} {...img} />}
    </LightboxTrigger>
  )
}
