import { createHash, randomUUID } from "node:crypto"
import { readFile, rename, rm, writeFile } from "node:fs/promises"
import path from "node:path"

const SEPARATOR = "\n§\n"

export const MEMORY_FILES = {
  user: { file: "USER.md", limit: 1375 },
  memory: { file: "MEMORY.md", limit: 2200 },
} as const
export type MemoryTarget = keyof typeof MEMORY_FILES

export interface MemoryDoc {
  target: MemoryTarget
  entries: string[]
  chars: number
  limit: number
  /** Hash of the file as read. A write must send it back, because Hermes edits these files too. */
  version: string
}

export class MemoryConflict extends Error {}
export class MemoryInvalid extends Error {}

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16)

async function readRaw(file: string): Promise<string> {
  try {
    return await readFile(file, "utf8")
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return ""
    throw err
  }
}

function toDoc(target: MemoryTarget, raw: string): MemoryDoc {
  const entries = raw.split(SEPARATOR).map(s => s.trim()).filter(Boolean)
  return { target, entries, chars: entries.join(SEPARATOR).length, limit: MEMORY_FILES[target].limit, version: hash(raw) }
}

export async function readMemory(dir: string, target: MemoryTarget): Promise<MemoryDoc> {
  return toDoc(target, await readRaw(path.join(dir, MEMORY_FILES[target].file)))
}

export async function writeMemory(dir: string, target: MemoryTarget, entries: string[], version: string): Promise<MemoryDoc> {
  const { file, limit } = MEMORY_FILES[target]
  const cleaned = entries.map(s => s.trim()).filter(Boolean)
  if (cleaned.some(s => /^§$/m.test(s))) throw new MemoryInvalid("An entry cannot contain a line with only §")
  const next = cleaned.join(SEPARATOR)
  if (next.length > limit) throw new MemoryInvalid(`That is ${next.length} characters. The limit is ${limit}.`)
  const full = path.join(dir, file)
  if (hash(await readRaw(full)) !== version) throw new MemoryConflict("Hermes changed this file. Reload and try again.")
  const tmp = `${full}.thc-${randomUUID()}`
  try {
    await writeFile(tmp, next, { mode: 0o600 })
    await rename(tmp, full)
  } finally {
    await rm(tmp, { force: true })
  }
  return toDoc(target, next)
}
