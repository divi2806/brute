import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";
import { deployedProgramId } from "../src/lib/server-rpc";

const scripts = {
  indexer: "index-program-events.ts",
  keeper: "keeper-trigger-orders.ts",
  liquidator: "liquidate.ts",
};
const prisma = new PrismaClient();
const shutdown = new AbortController();

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => shutdown.abort());
}

async function runWorker(role: keyof typeof scripts) {
  const intervalMs = Number(process.env.WORKER_INTERVAL_MS ?? (role === "indexer" ? 120000 : 60000));
  if (!Number.isInteger(intervalMs) || intervalMs < 1000 || intervalMs > 240000) throw new Error("Worker interval must be 1000 to 240000 ms.");
  const programId = deployedProgramId().toBase58();
  while (!shutdown.signal.aborted) {
    const child = spawn(process.execPath, ["--import", "tsx", `scripts/${scripts[role]}`], { stdio: "inherit" });
    const stop = () => child.kill("SIGTERM");
    shutdown.signal.addEventListener("abort", stop, { once: true });
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", resolve);
    });
    shutdown.signal.removeEventListener("abort", stop);
    if (shutdown.signal.aborted) break;
    if (code === 0 && role !== "indexer") {
      await prisma.workerHeartbeat.upsert({
        where: { programId_role: { programId, role } },
        create: { programId, role },
        update: { checkedAt: new Date() },
      });
    }
    if (code !== 0) console.error(`${role} cycle failed with exit code ${code}.`);
    await sleep(intervalMs, undefined, { signal: shutdown.signal }).catch(error => {
      if (!shutdown.signal.aborted) throw error;
    });
  }
}

async function main() {
  const role = process.env.WORKER_ROLE;
  if (role !== "indexer" && role !== "keeper" && role !== "liquidator") throw new Error("Unknown WORKER_ROLE.");
  const relay = role === "keeper" && process.env.PYTH_API_KEY
    ? import("./refresh-oracles").then(({ refreshOracles }) => refreshOracles(shutdown.signal))
    : undefined;
  try {
    await Promise.all([runWorker(role), relay]);
  } finally {
    shutdown.abort();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
