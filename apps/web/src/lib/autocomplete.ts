import { useCallback, useEffect, useState } from "react"
import { api, type ContextMessage } from "./api"

export interface GhostSuggestion {
  base: string
  ghost: string
}

/**
 * Returns the remaining ghost suffix for the current draft.
 * If the user keeps typing characters that match the prediction, the suffix shrinks without flickering.
 */
export function remainingGhost(draft: string, suggestion: GhostSuggestion | null): string {
  if (!suggestion || !suggestion.ghost) return ""
  const full = suggestion.base + suggestion.ghost
  if (draft.startsWith(suggestion.base) && full.startsWith(draft) && draft.length < full.length) {
    return full.slice(draft.length)
  }
  return ""
}

/** Classifies a completed touch gesture on the composer when ghost text is visible. */
export function classifySwipe(dx: number, dy: number, threshold = 36): "accept" | "dismiss" | null {
  if (Math.abs(dx) < threshold || Math.abs(dx) <= Math.abs(dy) * 1.3) return null
  return dx > 0 ? "accept" : "dismiss"
}

const DEBOUNCE_MS = 280
const MIN_CHARS = 3
/** The API rejects longer drafts. */
const MAX_CHARS = 2000

export function useAutocomplete({
  value,
  enabled,
  active,
  context,
  personaName,
}: {
  value: string
  enabled: boolean
  active: boolean
  context: ContextMessage[]
  personaName?: string
}) {
  const [suggestion, setSuggestion] = useState<GhostSuggestion | null>(null)
  const [dismissed, setDismissed] = useState<string | null>(null)
  const ghost = enabled && active && dismissed !== value ? remainingGhost(value, suggestion) : ""

  const clear = useCallback(() => setSuggestion(null), [])
  const dismiss = useCallback(() => {
    setSuggestion(null)
    setDismissed(value)
  }, [value])

  useEffect(() => {
    if (!enabled || !active || ghost || dismissed === value || value.trim().length < MIN_CHARS || value.length > MAX_CHARS || value.endsWith("\n")) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void api
        .complete({ text: value, context, personaName }, controller.signal)
        .then(completion => {
          if (!controller.signal.aborted && completion) setSuggestion({ base: value, ghost: completion })
        })
        .catch(err => {
          if (!controller.signal.aborted) console.warn("autocomplete failed", err)
        })
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [value, enabled, active, ghost, dismissed, context, personaName])

  return { ghost, clear, dismiss }
}
