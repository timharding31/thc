import { createContext, useContext, useRef, type ReactNode } from "react"
import type { ThemeId } from "./brand"

const PortalRootContext = createContext<React.RefObject<HTMLDivElement | null> | null>(null)

export function usePortalContainer() {
  return useContext(PortalRootContext)
}

/**
 * Mounts Base UI portals inside the themed root so popovers and sheets inherit
 * @hh/brand and Tokyo Night CSS custom properties cleanly.
 */
export function ThemeRoot({
  theme,
  children,
}: {
  theme: ThemeId
  children: ReactNode
}) {
  const portalRef = useRef<HTMLDivElement | null>(null)
  return (
    <PortalRootContext.Provider value={portalRef}>
      <div
        data-theme={theme}
        ref={portalRef}
        className="min-h-dvh bg-[var(--bg)] text-[var(--fg)] antialiased selection:bg-[var(--wash-strong)]"
      >
        {children}
      </div>
    </PortalRootContext.Provider>
  )
}
