export interface Share {
  text: string
  files: File[]
}

const spaced = (s: string) => ` ${s.replace(/\s+/g, " ")} `

/** Joins the title, text and link, one per line. Leaves out a part that another part already contains. */
export function shareText(form: FormData): string {
  const parts = ["title", "text", "url"].map(name => String(form.get(name) ?? "").trim()).filter(Boolean)
  return [...new Set(parts)]
    .filter((part, _, all) => !all.some(other => other !== part && spaced(other).includes(spaced(part))))
    .join("\n")
}

/** Takes what `public/sw.js` kept. Only the caller whose delete succeeds gets a share, so two callers cannot both add it. */
export async function takeShares(): Promise<Share> {
  const cache = await caches.open("thc-share")
  const forms: FormData[] = []
  for (const key of await cache.keys()) {
    const kept = await cache.match(key)
    if (kept && (await cache.delete(key))) forms.push(await kept.formData())
  }
  return {
    text: forms.map(shareText).filter(Boolean).join("\n"),
    // A form with no file picked still sends one empty file.
    files: forms.flatMap(form => form.getAll("files")).filter(f => f instanceof File && f.size > 0) as File[],
  }
}
