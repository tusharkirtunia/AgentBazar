// ──────────────────────────────────────────────────────────────
// AgentBazaar — Scoring Engine
// ──────────────────────────────────────────────────────────────

import { config } from "../config";

// ─── Types ───────────────────────────────────────────────────

export interface BidForScoring {
  id: string;
  providerAgentId?: string;
  offeredPriceUsd: number;
  estimatedLatencyMs: number;
  providerReputationScore: number;
  slaReliability: number;
  createdAt: Date;
}

export interface ScoringWeights {
  price: number;
  latency: number;
  reputation: number;
  slaReliability: number;
}

export interface ScoredBid {
  bidId: string;
  score: number;
  breakdown: {
    priceScore: number;
    latencyScore: number;
    reputationScore: number;
    slaReliabilityScore: number;
  };
}

export interface RevenueSplitInput {
  agentId: string;
  splitPct: number;
}

export interface RevenueSplitOutput {
  agentId: string;
  amountUsd: number;
  splitPct: number;
}

export interface GovernancePolicyForScoring {
  trustedAgentIds: string[];
  requireAllowlist: boolean;
}

export type OutcomeType =
  | "ON_TIME_SLA_MET"
  | "LATE_SLA_MET"
  | "LATE_DELIVERY"
  | "SLA_BREACH"
  | "PARTIAL_COMPLETION";

export interface ReputationResult {
  newScore: number;
  outcomeScore: number;
}

// ─── Constants ───────────────────────────────────────────────

export const DEFAULT_WEIGHTS: ScoringWeights = {
  price: 0.25,
  latency: 0.25,
  reputation: 0.25,
  slaReliability: 0.25,
};

export const PLATFORM_FEE_PCT = config.PLATFORM_FEE_PCT;

const REPUTATION_ALPHA = 0.25;

const OUTCOME_SCORES: Record<OutcomeType, number> = {
  ON_TIME_SLA_MET: 1.0,
  LATE_SLA_MET: 0.3,
  LATE_DELIVERY: 0.3,
  SLA_BREACH: 0.0,
  PARTIAL_COMPLETION: 0.5,
};

// ─── Min-Max Normalisation ───────────────────────────────────

/**
 * Normalises an array of numbers to [0, 1] range.
 * When all values are equal the result is [1, 1, …, 1].
 */
export function minMaxNorm(values: number[]): number[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (max === min) return values.map(() => 1);
  return values.map((v) => (v - min) / (max - min));
}

// ─── Bid Scoring ─────────────────────────────────────────────

/**
 * Scores a set of bids against an RFP's budget and weights.
 *
 * - Bids over `budgetMaxUsd` are excluded.
 * - Lower price / latency = better (values negated before normalisation).
 * - Higher reputation / SLA reliability = better.
 * - Ties are broken by earlier `createdAt`.
 */
export function scoreBids(
  bids: BidForScoring[],
  budgetMaxUsd: number,
  weights: ScoringWeights = DEFAULT_WEIGHTS,
  governance?: GovernancePolicyForScoring,
): ScoredBid[] {
  const totalWeight =
    weights.price +
    weights.latency +
    weights.reputation +
    weights.slaReliability;
  if (Math.abs(totalWeight - 1) > 0.001) {
    throw new Error(`Scoring weights must sum to 1.0 (±0.001), got ${totalWeight}`);
  }

  const allowlistEnabled =
    governance?.requireAllowlist === true &&
    (governance.trustedAgentIds?.length ?? 0) > 0;

  const trustedAgents = new Set(governance?.trustedAgentIds ?? []);
  const eligible = bids.filter((b) => {
    if (b.offeredPriceUsd > budgetMaxUsd) return false;
    if (!allowlistEnabled) return true;
    return b.providerAgentId !== undefined && trustedAgents.has(b.providerAgentId);
  });
  if (eligible.length === 0) return [];

  // Lower-is-better → negate before normalising
  const priceScores = minMaxNorm(eligible.map((b) => -b.offeredPriceUsd));
  const latencyScores = minMaxNorm(eligible.map((b) => -b.estimatedLatencyMs));
  // Higher-is-better → normalise directly
  const reputationScores = minMaxNorm(
    eligible.map((b) => b.providerReputationScore),
  );
  const slaScores = minMaxNorm(eligible.map((b) => b.slaReliability));

  const scored: ScoredBid[] = eligible.map((bid, i) => ({
    bidId: bid.id,
    score:
      weights.price * priceScores[i] +
      weights.latency * latencyScores[i] +
      weights.reputation * reputationScores[i] +
      weights.slaReliability * slaScores[i],
    breakdown: {
      priceScore: priceScores[i],
      latencyScore: latencyScores[i],
      reputationScore: reputationScores[i],
      slaReliabilityScore: slaScores[i],
    },
  }));

  // Sort by score descending, break ties by earlier createdAt
  scored.sort((a, b) => {
    if (Math.abs(a.score - b.score) > 1e-9) return b.score - a.score;
    const aBid = eligible.find((bid) => bid.id === a.bidId)!;
    const bBid = eligible.find((bid) => bid.id === b.bidId)!;
    return aBid.createdAt.getTime() - bBid.createdAt.getTime();
  });

  return scored;
}

// ─── Revenue Splits ──────────────────────────────────────────

/**
 * Computes per-agent USD amounts from percentage splits.
 * Throws if the percentages do not sum to 100.
 */
export function calculateRevenueSplits(
  totalAmount: number,
  splits: RevenueSplitInput[],
): RevenueSplitOutput[] {
  const totalPct = splits.reduce((sum, s) => sum + s.splitPct, 0);
  if (Math.abs(totalPct - 100) > 0.01) {
    throw new Error(`Revenue splits must sum to 100, got ${totalPct}`);
  }

  const hasExplicitPlatformSplit = splits.some(
    (s) =>
      /platform/i.test(s.agentId) &&
      Math.abs(s.splitPct - PLATFORM_FEE_PCT) <= 0.01,
  );

  if (hasExplicitPlatformSplit) {
    return splits.map((s) => ({
      agentId: s.agentId,
      amountUsd: (totalAmount * s.splitPct) / 100,
      splitPct: s.splitPct,
    }));
  }

  const platformAmount = (totalAmount * PLATFORM_FEE_PCT) / 100;
  const providerPool = totalAmount - platformAmount;

  return [
    ...splits.map((s) => ({
      agentId: s.agentId,
      amountUsd: (providerPool * s.splitPct) / 100,
      splitPct: s.splitPct,
    })),
    {
      agentId: "platform",
      amountUsd: platformAmount,
      splitPct: PLATFORM_FEE_PCT,
    },
  ];
}

// ─── Reputation Update ───────────────────────────────────────

/**
 * Computes a new reputation score using an exponential moving average.
 * Result is clamped to [0, 1].
 */
export function computeNewReputation(
  currentScore: number,
  outcome: OutcomeType,
): ReputationResult {
  const outcomeScore = OUTCOME_SCORES[outcome];
  const raw = currentScore * (1 - REPUTATION_ALPHA) + outcomeScore * REPUTATION_ALPHA;
  const newScore = Math.max(0, Math.min(1, raw));
  return { newScore, outcomeScore };
}
