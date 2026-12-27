import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ThemeRoot, THEMES, type ThemeId } from "@thc/ui"
import { useEffect, useState } from "react"
import { BrowserRouter, Navigate, Route, Routes, useNavigate, useParams } from "react-router"
import { Palette } from "./components/Palette"
import { Shell } from "./components/Shell"
import { ApiError } from "./lib/api"
import { useAppEvents, useStored } from "./lib/hooks"
import { AgentPage } from "./pages/AgentPage"
import { DemoPage } from "./pages/DemoPage"
import { HomePage } from "./pages/HomePage"
import { InboxPage } from "./pages/InboxPage"
import { JobsPage } from "./pages/JobsPage"
import { LiveDemoPage } from "./pages/LiveDemoPage"
import { MemoryPage } from "./pages/MemoryPage"
import { RunsPage } from "./pages/RunsPage"
import { SettingsPage } from "./pages/SettingsPage"
import { ThreadPage } from "./pages/ThreadPage"

const client = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 10_000, retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500) },
  },
})

export function App() {
  return (
    <QueryClientProvider client={client}>
      {/* Without React transitions, a page change can finish inside a view transition. */}
      <BrowserRouter useTransitions={false}>
        <Main />
      </BrowserRouter>
    </QueryClientProvider>
  )
}

function Main() {
  const navigate = useNavigate()
  const [stored, setTheme] = useStored<ThemeId>("thc.theme", "tokyo-night")
  const theme = THEMES.some(t => t.id === stored) ? stored : "tokyo-night"
  const [searching, setSearching] = useState(false)
  useAppEvents()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey)) return
      e.preventDefault()
      setSearching(s => !s)
    }
    // A tapped notification asks the open window to move. A new one asks what the user is looking at.
    const onMessage = (e: MessageEvent<{ type: "navigate"; url: string } | { type: "path" }>) => {
      if (e.data.type === "navigate") void navigate(e.data.url)
      else e.ports[0].postMessage(location.pathname)
    }
    window.addEventListener("keydown", onKey)
    navigator.serviceWorker?.addEventListener("message", onMessage)
    return () => {
      window.removeEventListener("keydown", onKey)
      navigator.serviceWorker?.removeEventListener("message", onMessage)
    }
  }, [navigate])

  const search = () => setSearching(true)
  return (
    <ThemeRoot theme={theme}>
      <Routes>
        <Route element={<Shell onSearch={search} />}>
          <Route index element={<HomePage onSearch={search} />} />
          <Route path="t/:id" element={<KeyedThread />} />
          <Route path="agents/:id" element={<KeyedAgent />} />
          <Route path="inbox" element={<InboxPage />} />
          <Route path="jobs" element={<JobsPage />} />
          <Route path="runs" element={<RunsPage />} />
          <Route path="memory" element={<MemoryPage />} />
          <Route path="settings" element={<SettingsPage theme={theme} onTheme={setTheme} />} />
          <Route path="demo" element={<DemoPage theme={theme} onTheme={setTheme} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
        {/* Outside the shell, so that play and pause is its only control. */}
        <Route path="demo/live" element={<LiveDemoPage />} />
      </Routes>
      <Palette open={searching} onOpenChange={setSearching} />
    </ThemeRoot>
  )
}

/** A new key per thread, so no draft or scroll state leaks between threads. */
function KeyedThread() {
  const { id = "" } = useParams()
  return <ThreadPage key={id} id={id} />
}

function KeyedAgent() {
  const { id = "" } = useParams()
  return <AgentPage key={id} id={id} />
}
