import { Prisma } from "@prisma/client";
import { prisma } from "../../db";
import { HttpError } from "../../utils/errors";
import {
  scoreBids,
  type BidForScoring,
  type ScoringWeights,
  DEFAULT_WEIGHTS,
} from "../../market/scorer";
import type { CreateBidInput } from "./bids.schema";

// ─── Submit ──────────────────────────────────────────────────

export async function submitBid(input: CreateBidInput) {
  // 1 — RFP must exist and be open
  const rfp = await prisma.rfp.findUnique({
    where: { id: input.rfpId },
  });
  if (!rfp) throw new HttpError(404, "RFP not found");

  if (rfp.status !== "OPEN" && rfp.status !== "BIDDING") {
    throw new HttpError(400, `RFP is not accepting bids (status: ${rfp.status})`);
  }

  // 2 — provider must exist and be a PROVIDER
  const provider = await prisma.agent.findUnique({
    where: { id: input.providerAgentId },
  });
  if (!provider) throw new HttpError(404, "Provider agent not found");

  if (provider.type !== "PROVIDER") {
    throw new HttpError(400, "Only PROVIDER agents can submit bids");
  }

  // 3 — cannot bid on own RFP
  if (input.providerAgentId === rfp.buyerAgentId) {
    throw new HttpError(400, "Cannot bid on your own RFP");
  }

  // 4 — capability must belong to this provider
  const capability = await prisma.capability.findUnique({
    where: { id: input.capabilityId },
  });
  if (!capability) throw new HttpError(404, "Capability not found");

  if (capability.agentId !== input.providerAgentId) {
    throw new HttpError(400, "Capability does not belong to this provider");
  }

  // 5 — create bid
  return prisma.bid.create({
    data: {
      rfpId: input.rfpId,
      providerAgentId: input.providerAgentId,
      capabilityId: input.capabilityId,
      offeredPriceUsd: input.offeredPriceUsd,
      estimatedLatencyMs: input.estimatedLatencyMs,
      slaTerms: (input.slaTerms ?? {}) as Prisma.InputJsonValue,
      message: input.message ?? null,
      status: "PENDING",
    },
  });
}

// ─── Score ────────────────────────────────────────────────────

export async function scoreRfpBids(rfpId: string) {
  const rfp = await prisma.rfp.findUnique({ where: { id: rfpId } });
  if (!rfp) throw new HttpError(404, "RFP not found");

  const bids = await prisma.bid.findMany({
    where: { rfpId, status: "PENDING" },
    include: {
      providerAgent: { select: { id: true, reputationScore: true } },
    },
  });

  if (bids.length === 0) {
    throw new HttpError(422, "No pending bids to score");
  }

  // SLA reliability from reputation history
  const providerIds = [...new Set(bids.map((b) => b.providerAgentId))];
  const repEvents = await prisma.reputationEvent.findMany({
    where: { agentId: { in: providerIds } },
  });

  const slaMap = new Map<string, number>();
  for (const pid of providerIds) {
    const events = repEvents.filter((e) => e.agentId === pid);
    if (events.length === 0) {
      slaMap.set(pid, 0.5);
    } else {
      const avg =
        events.reduce((sum, e) => sum + e.outcomeScore, 0) / events.length;
      slaMap.set(pid, avg);
    }
  }

  // Build scoring inputs
  const bidsForScoring: BidForScoring[] = bids.map((b) => ({
    id: b.id,
    offeredPriceUsd: b.offeredPriceUsd,
    estimatedLatencyMs: b.estimatedLatencyMs,
    providerReputationScore: b.providerAgent.reputationScore,
    slaReliability: slaMap.get(b.providerAgentId) ?? 0.5,
    createdAt: b.createdAt,
  }));

  // Extract weights from RFP
  const rawWeights = rfp.scoringWeights as Record<string, number> | null;
  const weights: ScoringWeights =
    rawWeights && typeof rawWeights.price === "number"
      ? {
          price: rawWeights.price,
          latency: rawWeights.latency,
          reputation: rawWeights.reputation,
          slaReliability: rawWeights.slaReliability,
        }
      : DEFAULT_WEIGHTS;

  const scored = scoreBids(bidsForScoring, rfp.budgetMaxUsd, weights);

  // Persist scores
  await prisma.$transaction(
    scored.map((s) =>
      prisma.bid.update({
        where: { id: s.bidId },
        data: {
          score: s.score,
          scoreBreakdown: s.breakdown as unknown as Prisma.InputJsonValue,
          status: "SCORED",
        },
      }),
    ),
  );

  // Update RFP status
  await prisma.rfp.update({
    where: { id: rfpId },
    data: { status: "SCORING" },
  });

  // Return scored bids
  return prisma.bid.findMany({
    where: { rfpId },
    orderBy: { score: "desc" },
    include: {
      providerAgent: {
        select: { id: true, name: true, reputationScore: true },
      },
    },
  });
}

// ─── Read ────────────────────────────────────────────────────

export async function getBidById(id: string) {
  const bid = await prisma.bid.findUnique({
    where: { id },
    include: {
      providerAgent: {
        select: { id: true, name: true, reputationScore: true },
      },
    },
  });
  if (!bid) throw new HttpError(404, "Bid not found");
  return bid;
}
