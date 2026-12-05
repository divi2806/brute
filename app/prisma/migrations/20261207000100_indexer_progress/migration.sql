CREATE TABLE "IndexerProgress" (
    "programId" TEXT PRIMARY KEY,
    "signature" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
