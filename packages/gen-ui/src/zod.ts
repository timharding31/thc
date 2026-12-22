import { z } from "zod"

// Must run before any schema exists. Otherwise zod compiles validators with `new Function`,
// which the web app's security policy blocks.
z.config({ jitless: true })

export { z }
