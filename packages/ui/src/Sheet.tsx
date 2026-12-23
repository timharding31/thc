import { Drawer } from "@base-ui/react/drawer"
import type { ReactNode } from "react"
import { usePortalContainer } from "./PortalRoot"

/** Bottom sheet on phones, which a drag or a flick down closes. Centered dialog from `sm` up. */
export function Sheet({
  open,
  onOpenChange,
  title,
  aside,
  wide = false,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  aside?: ReactNode
  wide?: boolean
  children: ReactNode
}) {
  // The drawer reads and writes the transform property, so the phone sheet cannot use translate-y classes.
  const dialog = matchMedia("(min-width: 40rem)").matches
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal container={usePortalContainer()}>
        <Drawer.Backdrop className="fixed inset-0 z-40 bg-scrim opacity-[calc(1-var(--drawer-swipe-progress,0))] transition-opacity duration-160 data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:duration-0" />
        <Drawer.Viewport className="fixed inset-0 z-50">
          <Drawer.Popup
            data-base-ui-swipe-ignore={dialog ? "" : undefined}
            className={`fixed inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-[22px] bg-popover shadow-float outline-none transition-[transform,translate,opacity,scale] duration-180 ease-snappy after:absolute after:inset-x-0 after:top-full after:h-20 after:bg-popover max-sm:[transform:translateY(var(--drawer-swipe-movement-y,0px))] max-sm:data-ending-style:[transform:translateY(100%)] max-sm:data-starting-style:[transform:translateY(100%)] sm:after:hidden sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[calc(100%-3rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:data-ending-style:-translate-y-1/2 sm:data-ending-style:scale-[0.97] sm:data-ending-style:opacity-0 sm:data-starting-style:-translate-y-1/2 sm:data-starting-style:scale-[0.97] sm:data-starting-style:opacity-0 ${wide ? "sm:max-w-2xl" : "sm:max-w-md"}`}
          >
            <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-line-strong sm:hidden" />
            <div className="flex items-center gap-3 px-4 pt-3 pb-2.5">
              <Drawer.Title className="min-w-0 flex-1 text-base font-bold text-strong">{title}</Drawer.Title>
              {aside}
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
