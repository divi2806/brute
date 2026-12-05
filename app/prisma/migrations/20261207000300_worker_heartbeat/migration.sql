CREATE TABLE "WorkerHeartbeat" (
    "programId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("programId", "role")
);
