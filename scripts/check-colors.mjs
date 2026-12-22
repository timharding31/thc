// Components use theme tokens. Raw colors live only in packages/ui/src/tokens.css.
import { globSync, readFileSync } from "node:fs"

const RAW = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\(/i
const hits = globSync("{apps,packages}/*/src/**/*.tsx").flatMap(file =>
  readFileSync(file, "utf8").split("\n").flatMap((line, i) => (RAW.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : [])),
)
if (hits.length) {
  console.error("Raw colors found. Use a token from packages/ui/src/tokens.css:\n" + hits.join("\n"))
  process.exit(1)
}
