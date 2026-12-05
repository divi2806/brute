CREATE TABLE "FaucetClaim" (
    "owner" TEXT PRIMARY KEY,
    "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "FaucetClaim_claimedAt_idx" ON "FaucetClaim"("claimedAt");
