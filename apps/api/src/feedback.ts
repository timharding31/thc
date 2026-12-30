import { z } from "zod"
import { HermesError } from "./hermes"
import { callSocket } from "./socket"

export const feedbackText = z.string().trim().min(1).max(2000)
export const feedbackInput = z.strictObject({ text: feedbackText, from: z.enum(["user", "agent"]) })
export type Feedback = z.infer<typeof feedbackInput>

export type SendFeedback = ReturnType<typeof createFeedbackSender>

/** Sends feedback to the THC of the person who maintains this one, over that THC's feedback socket. */
export function createFeedbackSender(socketPath: string) {
  return async (feedback: Feedback) => {
    const { status, raw } = await callSocket(socketPath, "POST", "/feedback", feedback).catch(err => {
      console.error("feedback failed", (err as Error).message)
      throw new HermesError(502, "Feedback could not be sent. Try again later.")
    })
    if (status !== 200) throw new HermesError(status, (JSON.parse(raw) as { error: string }).error)
  }
}
