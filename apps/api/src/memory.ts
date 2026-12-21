import { readFile, writeFile, rename } from "node:fs/promises"
import path from "node:path"

const HERMES_HOME = process.env.HERMES_HOME || "/opt/data"
const MEM_DIR = path.join(HERMES_HOME, "memories")
const SEP = "\n§\n"

export type MemoryTarget = "user" | "memory"

const LIMITS: Record<MemoryTarget, number> = {
  user: 1375,
  memory: 2200,
}

const FILES: Record<MemoryTarget, string> = {
  user: path.join(MEM_DIR, "USER.md"),
  memory: path.join(MEM_DIR, "MEMORY.md"),
}

export interface MemoryPayload {
  target: MemoryTarget
  file: string
  entries: string[]
  chars: number
  limit: number
}

export async function readMemory(target: MemoryTarget): Promise<MemoryPayload> {
  const file = FILES[target]
  let raw = ""
  try {
    raw = await readFile(file, "utf8")
  } catch {
    raw = ""
  }
  const entries = raw
    .split(/\n§\n/)
    .map(s => s.trim())
    .filter(Boolean)
  const serialized = entries.join(SEP)
  return {
    target,
    file,
    entries,
    chars: serialized.length,
    limit: LIMITS[target],
  }
}

export async function writeMemory(target: MemoryTarget, entries: string[]): Promise<MemoryPayload> {
  const cleaned = entries.map(s => s.trim()).filter(Boolean)
  const serialized = cleaned.join(SEP)
  const limit = LIMITS[target]
  if (serialized.length > limit) {
    throw new Error(`Exceeds ${target} memory limit (${serialized.length}/${limit} chars)`)
  }
  const file = FILES[target]
  const tmp = `${file}.thc.tmp.${Date.now()}`
  await writeFile(tmp, serialized, "utf8")
  await rename(tmp, file)
  return { target, file, entries: cleaned, chars: serialized.length, limit }
}
