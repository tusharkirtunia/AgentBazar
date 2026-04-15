import {
  minMaxNorm,
  scoreBids,
  calculateRevenueSplits,
  computeNewReputation,
  type BidForScoring,
} from "../../src/market/scorer";

// ─── minMaxNorm ──────────────────────────────────────────────

describe("minMaxNorm", () => {
  it("normalises [1, 2, 3] to [0, 0.5, 1]", () => {
    expect(minMaxNorm([1, 2, 3])).toEqual([0, 0.5, 1]);
  });

  it("returns [1, 1, 1] when all values are equal", () => {
    expect(minMaxNorm([5, 5, 5])).toEqual([1, 1, 1]);
  });

  it("returns empty array for empty input", () => {
    expect(minMaxNorm([])).toEqual([]);
  });
});

// ─── scoreBids ───────────────────────────────────────────────

function makeBid(overrides: Partial<BidForScoring> & { id: string }): BidForScoring {
  return {
    offeredPriceUsd: 20,
    estimatedLatencyMs: 100,
    providerReputationScore: 0.5,
    slaReliability: 0.5,
    createdAt: new Date("2024-01-01"),
    ...overrides,
  };
}

describe("scoreBids", () => {
  it("returns score 1.0 for a single bid", () => {
    const bids = [makeBid({ id: "1" })];
    const result = scoreBids(bids, 100);
    expect(result).toHaveLength(1);
    expect(result[0].score).toBeCloseTo(1.0);
  });

  it("ranks highest reputation + lowest price first when reputation weight is 0.8", () => {
    const bids: BidForScoring[] = [
      makeBid({ id: "a", offeredPriceUsd: 30, providerReputationScore: 0.9, createdAt: new Date("2024-01-01") }),
      makeBid({ id: "b", offeredPriceUsd: 10, providerReputationScore: 0.5, createdAt: new Date("2024-01-02") }),
      makeBid({ id: "c", offeredPriceUsd: 20, providerReputationScore: 0.3, createdAt: new Date("2024-01-03") }),
    ];
    const weights = { price: 0.05, latency: 0.05, reputation: 0.8, slaReliability: 0.1 };

    const result = scoreBids(bids, 100, weights);
    expect(result[0].bidId).toBe("a"); // highest reputation
  });

  it("excludes bids over budgetMaxUsd", () => {
    const bids = [
      makeBid({ id: "cheap", offeredPriceUsd: 20 }),
      makeBid({ id: "expensive", offeredPriceUsd: 200 }),
    ];
    const result = scoreBids(bids, 50);
    expect(result).toHaveLength(1);
    expect(result[0].bidId).toBe("cheap");
  });

  it("breaks ties by earlier createdAt", () => {
    const bids = [
      makeBid({ id: "late", createdAt: new Date("2024-06-01") }),
      makeBid({ id: "early", createdAt: new Date("2024-01-01") }),
    ];
    const result = scoreBids(bids, 100);
    // Same scores (identical metrics) → earlier createdAt first
    expect(result[0].bidId).toBe("early");
    expect(result[1].bidId).toBe("late");
  });
});

// ─── calculateRevenueSplits ──────────────────────────────────

describe("calculateRevenueSplits", () => {
  it("correctly splits when percentages sum to 100", () => {
    const splits = calculateRevenueSplits(1000, [
      { agentId: "provider", splitPct: 70 },
      { agentId: "buyer", splitPct: 25 },
      { agentId: "platform", splitPct: 5 },
    ]);

    expect(splits).toEqual([
      { agentId: "provider", amountUsd: 700, splitPct: 70 },
      { agentId: "buyer", amountUsd: 250, splitPct: 25 },
      { agentId: "platform", amountUsd: 50, splitPct: 5 },
    ]);
  });

  it("throws when percentages do not sum to 100", () => {
    expect(() =>
      calculateRevenueSplits(1000, [
        { agentId: "a", splitPct: 50 },
        { agentId: "b", splitPct: 30 },
      ]),
    ).toThrow(/sum to 100/i);
  });
});

// ─── computeNewReputation ────────────────────────────────────

describe("computeNewReputation", () => {
  it("increases score for ON_TIME_SLA_MET", () => {
    const { newScore } = computeNewReputation(0.5, "ON_TIME_SLA_MET");
    expect(newScore).toBeGreaterThan(0.5);
  });

  it("decreases score for SLA_BREACH", () => {
    const { newScore } = computeNewReputation(0.5, "SLA_BREACH");
    expect(newScore).toBeLessThan(0.5);
  });

  it("keeps score bounded in [0, 1]", () => {
    const high = computeNewReputation(0.99, "ON_TIME_SLA_MET");
    expect(high.newScore).toBeLessThanOrEqual(1);
    expect(high.newScore).toBeGreaterThanOrEqual(0);

    const low = computeNewReputation(0.01, "SLA_BREACH");
    expect(low.newScore).toBeLessThanOrEqual(1);
    expect(low.newScore).toBeGreaterThanOrEqual(0);
  });
});
