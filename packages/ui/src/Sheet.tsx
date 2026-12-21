import { Dialog } from "@base-ui/react/dialog"
import type { ReactNode } from "react"
import { usePortalContainer } from "./PortalRoot"

export function Sheet({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  children: ReactNode
}) {
  const container = usePortalContainer()
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={container?.current ?? undefined}>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px] transition-opacity duration-150" />
        <Dialog.Popup className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-lg rounded-t-[22px] border border-[var(--line-strong)] bg-[var(--popover)] p-4 pb-6 shadow-[var(--sh-float)] transition-transform duration-160 ease-[var(--ease-snappy)] sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-full sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[18px]">
          <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[var(--line-strong)] sm:hidden" />
          <Dialog.Title className="mb-3 text-sm font-bold text-[var(--fg-strong)]">
            {title}
          </Dialog.Title>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
