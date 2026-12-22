import { randomUUID } from "node:crypto"
import { realpath, stat, writeFile } from "node:fs/promises"
import path from "node:path"

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".pdf": "application/pdf",
  ".md": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/plain; charset=utf-8",
  ".json": "text/plain; charset=utf-8",
}

/** Resolves a path an agent mentioned to a servable file, or null. Symlinks cannot lead out of the allowed roots. */
export async function resolveMedia(requested: string, roots: string[]): Promise<{ file: string; type: string; size: number } | null> {
  const type = TYPES[path.extname(requested).toLowerCase()]
  if (!type || !path.isAbsolute(requested)) return null
  try {
    const file = await realpath(requested)
    if (TYPES[path.extname(file).toLowerCase()] !== type) return null
    const realRoots = await Promise.all(roots.map(r => realpath(r).catch(() => null)))
    if (!realRoots.some(root => root && file.startsWith(root + path.sep))) return null
    const info = await stat(file)
    return info.isFile() ? { file, type, size: info.size } : null
  } catch {
    return null
  }
}

/** Saves an upload under a name that is unique and safe inside a MEDIA: line. Returns its path. */
export async function saveUpload(dir: string, file: File): Promise<string> {
  const { name, ext } = path.parse(file.name.replace(/[^\w.-]+/g, "-"))
  const target = path.join(dir, `${randomUUID().slice(0, 8)}-${name.slice(-80)}${ext.slice(0, 12)}`)
  await writeFile(target, Buffer.from(await file.arrayBuffer()), { flag: "wx" })
  return target
}
