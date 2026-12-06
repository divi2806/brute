import { prisma } from "./db";
import { deployedProgramId } from "./server-rpc";

export async function healthyWorker(role: "keeper" | "liquidator") {
  const worker = await prisma.workerHeartbeat.findUnique({
    where: { programId_role: { programId: deployedProgramId().toBase58(), role } },
  });
  return Boolean(worker && Date.now() - worker.checkedAt.getTime() <= 600000);
}

export async function canCreateTriggers() {
  return process.env.BRUTE_TRIGGER_ORDERS_ENABLED === "true" && await healthyWorker("keeper").catch(() => false);
}
