import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const worker = process.env.WORKER_ROLE;
const args = worker
  ? [require.resolve("tsx/cli"), "scripts/railway-worker.ts"]
  : [require.resolve("next/dist/bin/next"), "start"];
const child = spawn(process.execPath, args, { stdio: "inherit" });
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => child.kill(signal));
}
child.on("exit", (code, signal) => {
  process.exitCode = code ?? (signal === "SIGTERM" ? 143 : 1);
});
