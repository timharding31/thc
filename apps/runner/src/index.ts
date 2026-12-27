import { readFileSync } from "node:fs"
import path from "node:path"
import { createRunner, type RunnerConfig } from "./runner.ts"
import { createRunnerServer } from "./server.ts"

const settings = JSON.parse(readFileSync(process.argv[2], "utf8")) as Pick<RunnerConfig, "defaultCost" | "maxCost" | "repos">
const runner = createRunner({
  ...settings,
  home: process.env.STATE_DIRECTORY ?? "",
  loop: path.join(import.meta.dirname, "../loop.sh"),
  archive: path.join(import.meta.dirname, "../archive.mjs"),
  // Ubuntu builds Node without TypeScript support, so the lab server runs the compiled files.
  claude: `${process.execPath} ${path.join(import.meta.dirname, "claude.js")}`,
  remote: repo => `https://github.com/${repo}.git`,
})

await runner.recover()
// systemd opens the socket and passes it as the first descriptor after stderr.
createRunnerServer(runner).listen({ fd: 3 })
