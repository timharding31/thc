import { Menu as Base } from "@base-ui/react/menu"
import type { ReactElement, ReactNode } from "react"
import { usePortalContainer } from "./PortalRoot"

export function Menu({ trigger, children }: { trigger: ReactElement; children: ReactNode }) {
  return (
    <Base.Root>
      <Base.Trigger render={trigger} />
      <Base.Portal container={usePortalContainer()}>
        <Base.Positioner sideOffset={6} align="end" className="z-50 outline-none">
          <Base.Popup className="min-w-44 origin-(--transform-origin) rounded-lg bg-popover p-1 shadow-float outline-none transition-[scale,opacity] duration-120 ease-snappy data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            {children}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  )
}

export function MenuItem({ icon, danger = false, onClick, children }: { icon: ReactNode; danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Base.Item
      onClick={onClick}
      className={`flex h-9 cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-sm font-medium outline-none data-highlighted:bg-wash pointer-coarse:h-11 ${danger ? "text-danger" : "text-strong"}`}
    >
      {icon}
      {children}
    </Base.Item>
  )
}
