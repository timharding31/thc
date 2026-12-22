import { Dialog } from "@base-ui/react/dialog"
import type { ReactNode } from "react"
import { usePortalContainer } from "./PortalRoot"

/** Bottom sheet on phones, centered dialog from `sm` up. */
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
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={usePortalContainer()}>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-scrim transition-opacity duration-160 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          className={`fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-[22px] bg-popover shadow-float outline-none transition-[translate,opacity,scale] duration-180 ease-snappy data-ending-style:translate-y-full data-starting-style:translate-y-full sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[calc(100%-3rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:data-ending-style:-translate-y-1/2 sm:data-ending-style:scale-[0.97] sm:data-ending-style:opacity-0 sm:data-starting-style:-translate-y-1/2 sm:data-starting-style:scale-[0.97] sm:data-starting-style:opacity-0 ${wide ? "sm:max-w-2xl" : "sm:max-w-md"}`}
        >
          <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-line-strong sm:hidden" />
          <div className="flex items-center gap-3 px-4 pt-3 pb-2.5">
            <Dialog.Title className="min-w-0 flex-1 text-base font-bold text-strong">{title}</Dialog.Title>
            {aside}
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
