import { Prisma } from "@prisma/client";
import { prisma } from "../../db";
import { config } from "../../config";
import { HttpError } from "../../utils/errors";
import { getBroadcaster } from "../../market/broadcaster";
import type { CreateRfpInput } from "./rfp.schema";

// ─── Create ──────────────────────────────────────────────────

export async function createRfp(input: CreateRfpInput) {
  // 1 — buyer must exist
  const buyer = await prisma.agent.findUnique({
    where: { id: input.buyerAgentId },
  });
  if (!buyer) throw new HttpError(404, "Buyer agent not found");

  // 2 — validate scoring weights sum to 1.0
  if (input.scoringWeights) {
    const { price, latency, reputation, slaReliability } =
      input.scoringWeights;
    const sum = price + latency + reputation + slaReliability;
    if (Math.abs(sum - 1.0) > 0.001) {
      throw new HttpError(400, "scoringWeights must sum to 1.0");
    }
  }

  // 3 — governance budget cap
  const policy = await prisma.governancePolicy.findUnique({
    where: { agentId: input.buyerAgentId },
  });
  if (policy && input.budgetMaxUsd > (policy.maxContractValueUsd ?? Infinity)) {
    throw new HttpError(
      400,
      `Budget exceeds governance cap of $${policy.maxContractValueUsd}`,
    );
  }

  // 4 — create RFP
  const biddingClosesAt = new Date(
    Date.now() + config.BIDDING_WINDOW_MS,
  );

  const rfp = await prisma.rfp.create({
    data: {
      buyerAgentId: input.buyerAgentId,
      title: input.title,
      description: input.description,
      requiredCapabilityTags: input.requiredCapabilityTags,
      budgetMaxUsd: input.budgetMaxUsd,
      deadlineMs: input.deadlineMs,
      scoringWeights: (input.scoringWeights ?? {}) as Prisma.InputJsonValue,
      biddingClosesAt,
      status: "OPEN",
    },
  });

  // 5 — broadcast to Redis (non-fatal if Redis is unavailable)
  try {
    await getBroadcaster().broadcast(rfp);
  } catch {
    // Redis down — RFP was still persisted
  }

  return rfp;
}

// ─── Read ────────────────────────────────────────────────────

export async function getRfpById(id: string) {
  const rfp = await prisma.rfp.findUnique({
    where: { id },
    include: {
      bids: {
        select: { id: true, score: true, status: true },
        orderBy: { score: "desc" },
      },
      buyerAgent: { select: { id: true, name: true } },
    },
  });
  if (!rfp) throw new HttpError(404, "RFP not found");

  return {
    ...rfp,
    bidCount: rfp.bids.length,
    topBidScore: rfp.bids[0]?.score ?? null,
  };
}

// ─── Bids for an RFP ─────────────────────────────────────────

export async function getRfpBids(id: string) {
  const rfp = await prisma.rfp.findUnique({ where: { id } });
  if (!rfp) throw new HttpError(404, "RFP not found");

  const bids = await prisma.bid.findMany({
    where: { rfpId: id },
    include: {
      providerAgent: {
        select: { id: true, name: true, reputationScore: true },
      },
    },
  });

  // Sort: scored bids first (desc), then unscored (by createdAt asc)
  bids.sort((a, b) => {
    if (a.score !== null && b.score !== null) return b.score - a.score;
    if (a.score !== null) return -1;
    if (b.score !== null) return 1;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  return bids;
}

// ─── Award ───────────────────────────────────────────────────

export async function awardRfp(rfpId: string, bidId?: string) {
  const rfp = await prisma.rfp.findUnique({
    where: { id: rfpId },
    include: {
      bids: { orderBy: { score: "desc" } },
    },
  });
  if (!rfp) throw new HttpError(404, "RFP not found");

  if (rfp.bids.length === 0) {
    throw new HttpError(
      422,
      "Cannot award RFP: no bids have been submitted",
    );
  }

  const scoredBids = rfp.bids.filter((b) => b.score !== null);
  if (scoredBids.length === 0) {
    throw new HttpError(
      422,
      "Cannot award RFP: bids have not been scored yet",
    );
  }

  const winningBid = bidId
    ? scoredBids.find((b) => b.id === bidId)
    : scoredBids[0];

  if (!winningBid) throw new HttpError(404, "Bid not found on this RFP");

  // Create contract + update statuses transactionally
  const [contract] = await prisma.$transaction([
    prisma.contract.create({
      data: {
        rfpId: rfp.id,
        bidId: winningBid.id,
        buyerAgentId: rfp.buyerAgentId,
        providerAgentId: winningBid.providerAgentId,
        agreedPriceUsd: winningBid.offeredPriceUsd,
        deadlineAt: new Date(Date.now() + rfp.deadlineMs),
        slaTerms: winningBid.slaTerms as Prisma.InputJsonValue,
      },
    }),
    prisma.bid.update({
      where: { id: winningBid.id },
      data: { status: "AWARDED" },
    }),
    prisma.bid.updateMany({
      where: { rfpId: rfp.id, id: { not: winningBid.id } },
      data: { status: "REJECTED" },
    }),
    prisma.rfp.update({
      where: { id: rfpId },
      data: { status: "AWARDED" },
    }),
  ]);

  return contract;
}
