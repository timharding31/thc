import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router"
import { api } from "./api"
import { keys } from "./hooks"

export const newId = () => crypto.randomUUID()

/**
 * Uploads the files, creates the thread, sends its first message, then opens it. A failed upload creates nothing.
 * shortcut: a retry uploads every file again, keep the finished paths if that wastes too much data.
 */
export function useStartThread() {
  const client = useQueryClient()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: async ({ personaId, text, files }: { personaId: string; text: string; files: File[] }) => {
      const lines = text ? [text] : []
      for (const file of files) lines.push(`MEDIA:${(await api.upload(file)).path}`)
      const thread = await api.createThread(personaId)
      await api.send(thread.id, lines.join("\n"), newId())
      return thread
    },
    onSuccess: thread => {
      void client.invalidateQueries({ queryKey: keys.threads })
      void navigate(`/t/${thread.id}`)
    },
  })
}
