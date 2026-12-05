CREATE TYPE "TradeEventType" AS ENUM ('POSITION_OPENED', 'POSITION_CLOSED', 'POSITION_LIQUIDATED', 'COLLATERAL_DEPOSITED', 'COLLATERAL_WITHDRAWN');

CREATE TYPE "TriggerOrderType" AS ENUM ('TAKE_PROFIT', 'STOP_LOSS');

CREATE TYPE "TriggerOrderSide" AS ENUM ('LONG', 'SHORT');

CREATE TYPE "TriggerOrderStatus" AS ENUM ('ACTIVE', 'TRIGGERED', 'CANCELLED', 'FAILED');

CREATE TABLE "IndexedSignature" (
    "signature" TEXT NOT NULL,
    "slot" BIGINT NOT NULL,
    "blockTime" TIMESTAMP(3),
    "status" TEXT NOT NULL,
    "indexedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IndexedSignature_pkey" PRIMARY KEY ("signature")
);

CREATE TABLE "TradeEvent" (
    "id" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "slot" BIGINT NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "eventType" "TradeEventType" NOT NULL,
    "owner" TEXT,
    "market" TEXT,
    "marketSymbol" TEXT,
    "position" TEXT,
    "side" TEXT,
    "sizeUsd" DECIMAL(20,6),
    "collateralUsd" DECIMAL(20,6),
    "feeUsd" DECIMAL(20,6),
    "entryPrice" DECIMAL(20,6),
    "exitPrice" DECIMAL(20,6),
    "pnlUsd" DECIMAL(20,6),
    "fundingUsd" DECIMAL(20,6),
    "settlementUsd" DECIMAL(20,6),
    "amount" DECIMAL(20,6),
    "keeper" TEXT,
    "closedBy" TEXT,
    "raw" JSONB NOT NULL,
    "blockTime" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TradeEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TriggerOrder" (
    "id" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "marketKey" TEXT NOT NULL,
    "marketSymbol" TEXT NOT NULL,
    "type" "TriggerOrderType" NOT NULL,
    "side" "TriggerOrderSide" NOT NULL,
    "triggerPrice" DECIMAL(20,6) NOT NULL,
    "sizeUsd" DECIMAL(20,6),
    "status" "TriggerOrderStatus" NOT NULL DEFAULT 'ACTIVE',
    "position" TEXT,
    "createdSignature" TEXT,
    "executedSignature" TEXT,
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "triggeredAt" TIMESTAMP(3),

    CONSTRAINT "TriggerOrder_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TradeEvent_owner_createdAt_idx" ON "TradeEvent"("owner", "createdAt");

CREATE INDEX "TradeEvent_marketSymbol_createdAt_idx" ON "TradeEvent"("marketSymbol", "createdAt");

CREATE INDEX "TradeEvent_eventType_createdAt_idx" ON "TradeEvent"("eventType", "createdAt");

CREATE UNIQUE INDEX "TradeEvent_signature_logIndex_key" ON "TradeEvent"("signature", "logIndex");

CREATE INDEX "TriggerOrder_owner_status_idx" ON "TriggerOrder"("owner", "status");

CREATE INDEX "TriggerOrder_marketKey_status_idx" ON "TriggerOrder"("marketKey", "status");

