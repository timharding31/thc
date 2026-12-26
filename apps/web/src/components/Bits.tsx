import type { ReactNode } from "react"
import { usePersona } from "../lib/hooks"
import { Cat } from "./cat/Cat"

export function Avatar({ personaId, className = "size-8" }: { personaId: string | null | undefined; className?: string }) {
  const persona = usePersona(personaId)
  return (
    <span style={{ backgroundColor: persona?.look.color }} className={`block shrink-0 overflow-hidden rounded-full bg-raised ${className}`}>
      {persona && <Cat still look={persona.look} mood="portrait" viewBox="26 6 348 348" className="size-full" />}
    </span>
  )
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-2 text-compact font-semibold text-dim">{children}</h2>
}

export function Page({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line px-4 pt-safe">
        <h1 className="min-w-0 flex-1 truncate text-base font-bold text-strong">{title}</h1>
        {actions}
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-2xl px-4 py-5">{children}</div>
      </main>
    </div>
  )
}

export function ErrorNote({ error, children }: { error: unknown; children?: ReactNode }) {
  if (!error) return null
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md bg-danger-bg px-3.5 py-2.5 text-sm font-medium text-danger">
      <span className="min-w-0 flex-1 break-words">{error instanceof Error ? error.message : String(error)}</span>
      {children}
    </div>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="py-10 text-center text-sm text-dim">{children}</p>
