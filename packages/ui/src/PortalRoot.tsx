import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import type { ThemeId } from "./brand"

const PortalContext = createContext<HTMLElement | null>(null)

/** Portals mount inside the themed root, so sheets and menus inherit its tokens. */
export function usePortalContainer(): HTMLElement | undefined {
  return useContext(PortalContext) ?? undefined
}

export function ThemeRoot({ theme, children }: { theme: ThemeId; children: ReactNode }) {
  const [root, setRoot] = useState<HTMLElement | null>(null)

  useEffect(() => {
    // The page behind the root shows during overscroll and in the Android status bar.
    document.documentElement.dataset.theme = theme
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg)
  }, [theme])

  return (
    <div data-theme={theme} ref={setRoot} className="h-full bg-bg text-fg antialiased selection:bg-wash-strong">
      <PortalContext.Provider value={root}>{children}</PortalContext.Provider>
    </div>
  )
}
