-- CreateEnum
CREATE TYPE "AgentType" AS ENUM ('BUYER', 'PROVIDER', 'ORCHESTRATOR');

-- CreateEnum
CREATE TYPE "PricingModel" AS ENUM ('FLAT', 'PER_UNIT', 'DYNAMIC');

-- CreateEnum
CREATE TYPE "RfpStatus" AS ENUM ('OPEN', 'BIDDING', 'SCORING', 'AWARDED', 'NO_BIDS', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BidStatus" AS ENUM ('PENDING', 'SCORED', 'AWARDED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "ContractStatus" AS ENUM ('PENDING_ACCEPTANCE', 'ACTIVE', 'EXECUTING', 'COMPLETED', 'SLA_BREACH', 'RECONTRACTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SettlementOutcome" AS ENUM ('SUCCESS', 'PARTIAL', 'FAILED', 'DISPUTED');

-- CreateEnum
CREATE TYPE "SplitRole" AS ENUM ('PRIMARY_PROVIDER', 'SUBCONTRACTOR', 'PLATFORM_FEE');

-- CreateTable
CREATE TABLE "Agent" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "AgentType" NOT NULL,
    "walletAddress" TEXT NOT NULL,
    "reputationScore" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "strategyConfig" JSONB NOT NULL DEFAULT '{}',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Agent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Capability" (
    "id" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "tags" TEXT[],
    "pricingModel" "PricingModel" NOT NULL DEFAULT 'FLAT',
    "basePriceUsd" DOUBLE PRECISION NOT NULL,
    "avgLatencyMs" INTEGER NOT NULL,
    "slaGuarantees" JSONB NOT NULL DEFAULT '{}',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Capability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rfp" (
    "id" UUID NOT NULL,
    "buyerAgentId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "requiredCapabilityTags" TEXT[],
    "budgetMaxUsd" DOUBLE PRECISION NOT NULL,
    "deadlineMs" INTEGER NOT NULL,
    "biddingClosesAt" TIMESTAMP(3) NOT NULL,
    "scoringWeights" JSONB NOT NULL DEFAULT '{}',
    "status" "RfpStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rfp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bid" (
    "id" UUID NOT NULL,
    "rfpId" UUID NOT NULL,
    "providerAgentId" UUID NOT NULL,
    "capabilityId" UUID NOT NULL,
    "offeredPriceUsd" DOUBLE PRECISION NOT NULL,
    "estimatedLatencyMs" INTEGER NOT NULL,
    "slaTerms" JSONB NOT NULL DEFAULT '{}',
    "message" TEXT,
    "score" DOUBLE PRECISION,
    "scoreBreakdown" JSONB,
    "status" "BidStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Bid_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contract" (
    "id" UUID NOT NULL,
    "rfpId" UUID NOT NULL,
    "bidId" UUID NOT NULL,
    "buyerAgentId" UUID NOT NULL,
    "providerAgentId" UUID NOT NULL,
    "agreedPriceUsd" DOUBLE PRECISION NOT NULL,
    "deadlineAt" TIMESTAMP(3) NOT NULL,
    "slaTerms" JSONB NOT NULL,
    "fallbackProviderAgentId" TEXT,
    "status" "ContractStatus" NOT NULL DEFAULT 'PENDING_ACCEPTANCE',
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subcontract" (
    "id" UUID NOT NULL,
    "parentContractId" UUID NOT NULL,
    "providerAgentId" TEXT NOT NULL,
    "capabilityId" TEXT NOT NULL,
    "agreedPriceUsd" DOUBLE PRECISION NOT NULL,
    "revenueSplitPct" DOUBLE PRECISION NOT NULL,
    "status" "ContractStatus" NOT NULL DEFAULT 'PENDING_ACCEPTANCE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Subcontract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Settlement" (
    "id" UUID NOT NULL,
    "contractId" UUID NOT NULL,
    "totalPaidUsd" DOUBLE PRECISION NOT NULL,
    "mockTxHash" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "outcome" "SettlementOutcome" NOT NULL,
    "settledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Settlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SettlementSplit" (
    "id" UUID NOT NULL,
    "settlementId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "amountUsd" DOUBLE PRECISION NOT NULL,
    "splitPct" DOUBLE PRECISION NOT NULL,
    "role" "SplitRole" NOT NULL,

    CONSTRAINT "SettlementSplit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReputationEvent" (
    "id" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "contractId" TEXT NOT NULL,
    "scoreBefore" DOUBLE PRECISION NOT NULL,
    "scoreAfter" DOUBLE PRECISION NOT NULL,
    "outcomeScore" DOUBLE PRECISION NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReputationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GovernancePolicy" (
    "id" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "budgetCapUsd" DOUBLE PRECISION NOT NULL DEFAULT 100.0,
    "trustedAgentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "requireAllowlist" BOOLEAN NOT NULL DEFAULT false,
    "maxContractValueUsd" DOUBLE PRECISION NOT NULL DEFAULT 50.0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GovernancePolicy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Agent_walletAddress_key" ON "Agent"("walletAddress");

-- CreateIndex
CREATE INDEX "Agent_type_idx" ON "Agent"("type");

-- CreateIndex
CREATE INDEX "Agent_reputationScore_idx" ON "Agent"("reputationScore");

-- CreateIndex
CREATE INDEX "Capability_agentId_idx" ON "Capability"("agentId");

-- CreateIndex
CREATE INDEX "Capability_tags_idx" ON "Capability"("tags");

-- CreateIndex
CREATE INDEX "Capability_active_idx" ON "Capability"("active");

-- CreateIndex
CREATE INDEX "Rfp_buyerAgentId_idx" ON "Rfp"("buyerAgentId");

-- CreateIndex
CREATE INDEX "Rfp_status_idx" ON "Rfp"("status");

-- CreateIndex
CREATE INDEX "Rfp_requiredCapabilityTags_idx" ON "Rfp"("requiredCapabilityTags");

-- CreateIndex
CREATE INDEX "Bid_rfpId_idx" ON "Bid"("rfpId");

-- CreateIndex
CREATE INDEX "Bid_providerAgentId_idx" ON "Bid"("providerAgentId");

-- CreateIndex
CREATE INDEX "Bid_score_idx" ON "Bid"("score");

-- CreateIndex
CREATE INDEX "Bid_status_idx" ON "Bid"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_rfpId_key" ON "Contract"("rfpId");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_bidId_key" ON "Contract"("bidId");

-- CreateIndex
CREATE INDEX "Contract_buyerAgentId_idx" ON "Contract"("buyerAgentId");

-- CreateIndex
CREATE INDEX "Contract_providerAgentId_idx" ON "Contract"("providerAgentId");

-- CreateIndex
CREATE INDEX "Contract_status_idx" ON "Contract"("status");

-- CreateIndex
CREATE INDEX "Subcontract_parentContractId_idx" ON "Subcontract"("parentContractId");

-- CreateIndex
CREATE INDEX "Subcontract_providerAgentId_idx" ON "Subcontract"("providerAgentId");

-- CreateIndex
CREATE UNIQUE INDEX "Settlement_contractId_key" ON "Settlement"("contractId");

-- CreateIndex
CREATE INDEX "Settlement_contractId_idx" ON "Settlement"("contractId");

-- CreateIndex
CREATE INDEX "Settlement_outcome_idx" ON "Settlement"("outcome");

-- CreateIndex
CREATE INDEX "SettlementSplit_settlementId_idx" ON "SettlementSplit"("settlementId");

-- CreateIndex
CREATE INDEX "SettlementSplit_agentId_idx" ON "SettlementSplit"("agentId");

-- CreateIndex
CREATE INDEX "ReputationEvent_agentId_idx" ON "ReputationEvent"("agentId");

-- CreateIndex
CREATE INDEX "ReputationEvent_contractId_idx" ON "ReputationEvent"("contractId");

-- CreateIndex
CREATE UNIQUE INDEX "GovernancePolicy_agentId_key" ON "GovernancePolicy"("agentId");

-- AddForeignKey
ALTER TABLE "Capability" ADD CONSTRAINT "Capability_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rfp" ADD CONSTRAINT "Rfp_buyerAgentId_fkey" FOREIGN KEY ("buyerAgentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_rfpId_fkey" FOREIGN KEY ("rfpId") REFERENCES "Rfp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_providerAgentId_fkey" FOREIGN KEY ("providerAgentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_capabilityId_fkey" FOREIGN KEY ("capabilityId") REFERENCES "Capability"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_rfpId_fkey" FOREIGN KEY ("rfpId") REFERENCES "Rfp"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_bidId_fkey" FOREIGN KEY ("bidId") REFERENCES "Bid"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_buyerAgentId_fkey" FOREIGN KEY ("buyerAgentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_providerAgentId_fkey" FOREIGN KEY ("providerAgentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subcontract" ADD CONSTRAINT "Subcontract_parentContractId_fkey" FOREIGN KEY ("parentContractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementSplit" ADD CONSTRAINT "SettlementSplit_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "Settlement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementSplit" ADD CONSTRAINT "SettlementSplit_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReputationEvent" ADD CONSTRAINT "ReputationEvent_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GovernancePolicy" ADD CONSTRAINT "GovernancePolicy_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
