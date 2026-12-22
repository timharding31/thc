import type { ReactNode } from "react"
import { usePersona } from "../lib/hooks"

export function Avatar({ personaId, className = "size-8" }: { personaId: string | null | undefined; className?: string }) {
  const persona = usePersona(personaId)
  return persona ? <img src={persona.avatar} alt="" className={`shrink-0 rounded-full ${className}`} /> : <span className={`shrink-0 rounded-full bg-raised ${className}`} />
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-2 text-[13px] font-semibold text-dim">{children}</h2>
}

export function Page({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line px-4 pt-[env(safe-area-inset-top)]">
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
