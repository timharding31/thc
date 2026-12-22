import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router"
import { api } from "./api"
import { keys } from "./hooks"

export const newId = () => crypto.randomUUID()

/** Creates the thread, sends its first message, then opens it. */
export function useStartThread() {
  const client = useQueryClient()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: async ({ personaId, text }: { personaId: string; text: string }) => {
      const thread = await api.createThread(personaId)
      await api.send(thread.id, text, newId())
      return thread
    },
    onSuccess: thread => {
      void client.invalidateQueries({ queryKey: keys.threads })
      void navigate(`/t/${thread.id}`)
    },
  })
}
