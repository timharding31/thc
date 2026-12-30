import { randomUUID } from "node:crypto"
import type { z } from "zod"
import type { Persona, personaEdit } from "./config"
import type { Db } from "./db"
import { HermesError } from "./hermes"

/** The user's agents. The database holds them, and `seed` only fills an empty one. */
export function createPersonas(db: Db, seed: Persona[]) {
  const insert = db.prepare("INSERT INTO personas (id, data) VALUES (?, ?)")
  const save = (p: Persona) => insert.run(p.id, JSON.stringify(p))
  if (!db.prepare("SELECT 1 FROM personas").get()) seed.forEach(save)
  const rows = db.prepare("SELECT data FROM personas ORDER BY rowid").all() as { data: string }[]
  /** Always current and never empty: edits change this array. The first one stands in for an agent that is gone. */
  const all = rows.map(r => JSON.parse(r.data) as Persona)

  const indexOf = (id: string) => {
    const index = all.findIndex(p => p.id === id)
    if (index < 0) throw new HermesError(404, "No such agent")
    return index
  }
  return {
    all,
    get: (id: string) => all[indexOf(id)],
    create(edit: z.infer<typeof personaEdit>): Persona {
      const persona = { ...edit, id: randomUUID() }
      save(persona)
      all.push(persona)
      return persona
    },
    update(id: string, edit: z.infer<typeof personaEdit>) {
      const index = indexOf(id)
      const persona = { ...all[index], ...edit }
      db.prepare("UPDATE personas SET data = ? WHERE id = ?").run(JSON.stringify(persona), id)
      all[index] = persona
    },
    remove(id: string) {
      const index = indexOf(id)
      if (all.length === 1) throw new HermesError(409, "Keep at least one agent")
      for (const [table, key] of [["personas", "id"], ["openings", "persona_id"]]) db.prepare(`DELETE FROM ${table} WHERE ${key} = ?`).run(id)
      all.splice(index, 1)
    },
  }
}
