import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import type { ThemeId } from "./brand"

const PortalContext = createContext<HTMLElement | null>(null)
const ThemeContext = createContext<ThemeId>("tokyo-night")

/** Portals mount inside the themed root, so sheets and menus inherit its tokens. */
export function usePortalContainer(): HTMLElement | undefined {
  return useContext(PortalContext) ?? undefined
}

/** For drawings that need color values and so must be redrawn when the theme changes. */
export function useTheme(): ThemeId {
  return useContext(ThemeContext)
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
      <ThemeContext.Provider value={theme}>
        <PortalContext.Provider value={root}>{children}</PortalContext.Provider>
      </ThemeContext.Provider>
    </div>
  )
}
