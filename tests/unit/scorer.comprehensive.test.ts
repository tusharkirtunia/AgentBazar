import {
  calculateRevenueSplits,
  computeNewReputation,
  minMaxNorm,
  PLATFORM_FEE_PCT,
  scoreBids,
  type BidForScoring,
} from "../../src/market/scorer";
import {
  AgentType,
  type Agent,
  type GovernancePolicy,
} from "@prisma/client";

function makeProviderAgent(overrides: Partial<Agent> & { id: string }): Agent {
  return {
    id: overrides.id,
    name: overrides.name ?? `Provider ${overrides.id}`,
    type: overrides.type ?? AgentType.PROVIDER,
    walletAddress: overrides.walletAddress ?? `0x${overrides.id.padEnd(40, "0").slice(0, 40)}`,
    reputationScore: overrides.reputationScore ?? 0.5,
    strategyConfig: overrides.strategyConfig ?? {},
    active: overrides.active ?? true,
    createdAt: overrides.createdAt ?? new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: overrides.updatedAt ?? new Date("2026-01-01T00:00:00.000Z"),
  };
}

function makeGovernancePolicy(
  overrides: Partial<GovernancePolicy> & { agentId: string },
): GovernancePolicy {
  return {
    id: overrides.id ?? `gov-${overrides.agentId}`,
    agentId: overrides.agentId,
    budgetCapUsd: overrides.budgetCapUsd ?? 1000,
    trustedAgentIds: overrides.trustedAgentIds ?? [],
    requireAllowlist: overrides.requireAllowlist ?? false,
    maxContractValueUsd: overrides.maxContractValueUsd ?? 1000,
    updatedAt: overrides.updatedAt ?? new Date("2026-01-01T00:00:00.000Z"),
  };
}

function makeBid(
  provider: Agent,
  overrides: Partial<BidForScoring> & { id: string },
): BidForScoring {
  return {
    id: overrides.id,
    providerAgentId: overrides.providerAgentId ?? provider.id,
    offeredPriceUsd: overrides.offeredPriceUsd ?? 100,
    estimatedLatencyMs: overrides.estimatedLatencyMs ?? 1000,
    providerReputationScore:
      overrides.providerReputationScore ?? provider.reputationScore,
    slaReliability: overrides.slaReliability ?? 0.9,
    createdAt: overrides.createdAt ?? new Date("2026-02-01T00:00:00.000Z"),
  };
}

function repeatedlyApplyOutcome(
  startingScore: number,
  outcome: Parameters<typeof computeNewReputation>[1],
  times: number,
): number {
  let score = startingScore;
  for (let i = 0; i < times; i += 1) {
    score = computeNewReputation(score, outcome).newScore;
  }
  return score;
}

describe("minMaxNorm edge cases", () => {
  it("returns [] for an empty array", () => {
    expect(minMaxNorm([])).toEqual([]);
  });

  it("returns [1.0] for a single element array", () => {
    expect(minMaxNorm([42])).toEqual([1]);
  });

  it("returns all 1.0 when every value is identical", () => {
    expect(minMaxNorm([7, 7, 7, 7])).toEqual([1, 1, 1, 1]);
  });

  it("handles negative numbers defensively", () => {
    const result = minMaxNorm([-10, -5, -1]);
    expect(result[0]).toBeCloseTo(0);
    expect(result[1]).toBeCloseTo(5 / 9);
    expect(result[2]).toBeCloseTo(1);
  });

  it("normalizes very large value differences correctly", () => {
    const result = minMaxNorm([0.001, 1000]);
    expect(result[0]).toBeCloseTo(0);
    expect(result[1]).toBeCloseTo(1);
  });
});

describe("scoreBids correctness", () => {
  const buyer = makeProviderAgent({ id: "buyer-1", type: AgentType.BUYER });
  const newProvider = makeProviderAgent({
    id: "provider-new",
    reputationScore: 0.5,
  });
  const experiencedProvider = makeProviderAgent({
    id: "provider-experienced",
    reputationScore: 0.9,
  });
  const premiumProvider = makeProviderAgent({
    id: "provider-premium",
    reputationScore: 0.99,
  });

  it("excludes bids that exceed the RFP budget entirely", () => {
    const bids = [
      makeBid(newProvider, { id: "within-budget", offeredPriceUsd: 95 }),
      makeBid(experiencedProvider, { id: "over-budget", offeredPriceUsd: 150 }),
    ];

    const result = scoreBids(bids, 100);

    expect(result).toHaveLength(1);
    expect(result.map((bid) => bid.bidId)).toEqual(["within-budget"]);
  });

  it("excludes non-allowlisted providers when governance requires an allowlist", () => {
    const governance = makeGovernancePolicy({
      agentId: buyer.id,
      trustedAgentIds: [experiencedProvider.id],
      requireAllowlist: true,
    });

    const bids = [
      makeBid(newProvider, { id: "non-trusted" }),
      makeBid(experiencedProvider, { id: "trusted" }),
    ];

    const result = scoreBids(bids, 500, undefined, governance);

    expect(result.map((bid) => bid.bidId)).toEqual(["trusted"]);
  });

  it("throws a clear error when weights do not sum to 1.0 within tolerance", () => {
    const bids = [makeBid(newProvider, { id: "bid-1" })];

    expect(() =>
      scoreBids(bids, 500, {
        price: 0.4,
        latency: 0.3,
        reputation: 0.2,
        slaReliability: 0.05,
      }),
    ).toThrow("Scoring weights must sum to 1.0 (±0.001), got 0.95");
  });

  it("is deterministic for the same inputs", () => {
    const bids = [
      makeBid(newProvider, {
        id: "bid-a",
        offeredPriceUsd: 100,
        estimatedLatencyMs: 900,
        createdAt: new Date("2026-02-01T00:00:00.000Z"),
      }),
      makeBid(experiencedProvider, {
        id: "bid-b",
        offeredPriceUsd: 110,
        estimatedLatencyMs: 800,
        createdAt: new Date("2026-02-02T00:00:00.000Z"),
      }),
      makeBid(premiumProvider, {
        id: "bid-c",
        offeredPriceUsd: 120,
        estimatedLatencyMs: 700,
        createdAt: new Date("2026-02-03T00:00:00.000Z"),
      }),
    ];

    const first = scoreBids(bids, 500);
    const second = scoreBids(bids, 500);

    expect(second).toEqual(first);
  });

  it("always ranks the cheapest bid first when price weight is 1.0", () => {
    const bids = [
      makeBid(premiumProvider, {
        id: "expensive-best-reputation",
        offeredPriceUsd: 500,
        providerReputationScore: 0.99,
      }),
      makeBid(newProvider, {
        id: "cheapest-low-reputation",
        offeredPriceUsd: 50,
        providerReputationScore: 0.1,
      }),
    ];

    const result = scoreBids(bids, 1000, {
      price: 1,
      latency: 0,
      reputation: 0,
      slaReliability: 0,
    });

    expect(result[0].bidId).toBe("cheapest-low-reputation");
  });

  it("ranks the experienced provider above a new one when reputation weight is at least 0.5", () => {
    const bids = [
      makeBid(newProvider, {
        id: "new-agent",
        offeredPriceUsd: 100,
        estimatedLatencyMs: 1000,
        slaReliability: 0.9,
      }),
      makeBid(experiencedProvider, {
        id: "experienced-agent",
        offeredPriceUsd: 100,
        estimatedLatencyMs: 1000,
        slaReliability: 0.9,
      }),
    ];

    const result = scoreBids(bids, 500, {
      price: 0.2,
      latency: 0.15,
      reputation: 0.5,
      slaReliability: 0.15,
    });

    expect(result[0].bidId).toBe("experienced-agent");
  });

  it("gives equal scores when all bids have identical metrics", () => {
    const bids = [
      makeBid(newProvider, {
        id: "a",
        offeredPriceUsd: 100,
        estimatedLatencyMs: 500,
        providerReputationScore: 0.7,
        slaReliability: 0.8,
        createdAt: new Date("2026-02-01T00:00:00.000Z"),
      }),
      makeBid(experiencedProvider, {
        id: "b",
        offeredPriceUsd: 100,
        estimatedLatencyMs: 500,
        providerReputationScore: 0.7,
        slaReliability: 0.8,
        createdAt: new Date("2026-02-02T00:00:00.000Z"),
      }),
      makeBid(premiumProvider, {
        id: "c",
        offeredPriceUsd: 100,
        estimatedLatencyMs: 500,
        providerReputationScore: 0.7,
        slaReliability: 0.8,
        createdAt: new Date("2026-02-03T00:00:00.000Z"),
      }),
    ];

    const result = scoreBids(bids, 500);

    expect(result).toHaveLength(3);
    expect(result.every((bid) => bid.score === result[0].score)).toBe(true);
  });
});

describe("calculateRevenueSplits correctness", () => {
  it("always allocates the platform fee as PLATFORM_FEE_PCT of the total", () => {
    const totalPaidUsd = 1234.56;

    const splits = calculateRevenueSplits(totalPaidUsd, [
      { agentId: "provider-a", splitPct: 100 },
    ]);

    const platformSplit = splits.find((split) => split.agentId === "platform");

    expect(platformSplit).toBeDefined();
    expect(platformSplit?.amountUsd).toBeCloseTo(
      (totalPaidUsd * PLATFORM_FEE_PCT) / 100,
    );
  });

  it("gives a single provider the remainder after the platform fee", () => {
    const totalPaidUsd = 1000;

    const splits = calculateRevenueSplits(totalPaidUsd, [
      { agentId: "provider-a", splitPct: 100 },
    ]);

    const providerSplit = splits.find((split) => split.agentId === "provider-a");

    expect(providerSplit?.amountUsd).toBeCloseTo(
      (totalPaidUsd * (100 - PLATFORM_FEE_PCT)) / 100,
    );
  });

  it("preserves total value for a 3-participant chain within cent precision", () => {
    const totalPaidUsd = 999.99;

    const splits = calculateRevenueSplits(totalPaidUsd, [
      { agentId: "primary-provider", splitPct: 50 },
      { agentId: "subcontractor-1", splitPct: 30 },
      { agentId: "subcontractor-2", splitPct: 20 },
    ]);

    const distributed = splits.reduce((sum, split) => sum + split.amountUsd, 0);

    expect(distributed.toFixed(2)).toBe(totalPaidUsd.toFixed(2));
  });

  it('throws when split percentages do not sum to 100 with the required message', () => {
    expect(() =>
      calculateRevenueSplits(1000, [
        { agentId: "provider-a", splitPct: 70 },
        { agentId: "provider-b", splitPct: 20 },
      ]),
    ).toThrow("Revenue splits must sum to 100, got 90");
  });
});

describe("computeNewReputation", () => {
  it("approaches 1.0 after 10 consecutive ON_TIME_SLA_MET outcomes", () => {
    const score = repeatedlyApplyOutcome(0.5, "ON_TIME_SLA_MET", 10);
    expect(score).toBeGreaterThan(0.85);
  });

  it("approaches 0.0 after 5 consecutive SLA_BREACH outcomes", () => {
    const score = repeatedlyApplyOutcome(0.5, "SLA_BREACH", 5);
    expect(score).toBeLessThan(0.15);
  });

  it("always keeps the score within [0, 1]", () => {
    const scores = [
      computeNewReputation(0, "ON_TIME_SLA_MET").newScore,
      computeNewReputation(1, "SLA_BREACH").newScore,
      computeNewReputation(0.99, "ON_TIME_SLA_MET").newScore,
      computeNewReputation(0.01, "SLA_BREACH").newScore,
      computeNewReputation(0.5, "LATE_SLA_MET").newScore,
    ];

    for (const score of scores) {
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(1);
    }
  });

  it("places LATE_SLA_MET between ON_TIME_SLA_MET and SLA_BREACH", () => {
    const currentScore = 0.5;

    const onTime = computeNewReputation(currentScore, "ON_TIME_SLA_MET").newScore;
    const late = computeNewReputation(currentScore, "LATE_SLA_MET").newScore;
    const breach = computeNewReputation(currentScore, "SLA_BREACH").newScore;

    expect(onTime).toBeGreaterThan(late);
    expect(late).toBeGreaterThan(breach);
  });
});
