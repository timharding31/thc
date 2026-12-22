import { FORM_EXAMPLE, parseSpec } from "@thc/gen-ui/catalog"
import { describe, expect, it } from "vitest"
import { loadPersonas } from "./config"
import { buildInstructions } from "./instructions"

const persona = loadPersonas()[0]

describe("buildInstructions", () => {
  it("shows a render_ui example that is valid", () => {
    expect(parseSpec(FORM_EXAMPLE)).toMatchObject({ ok: true })
    expect(buildInstructions(persona, [])).toContain(JSON.stringify(FORM_EXAMPLE))
  })
  it("lists the media roots as the place to save files", () => {
    expect(buildInstructions(persona, ["/srv/a", "/srv/b"])).toMatch(/Save any file.*\/srv\/a, \/srv\/b\./)
  })
  it("leaves that sentence out when no roots are configured", () => {
    expect(buildInstructions(persona, [])).not.toContain("Save any file")
  })
})
