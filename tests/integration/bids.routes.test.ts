/* eslint-disable @typescript-eslint/no-explicit-any */
const mockBroadcast = jest.fn().mockResolvedValue(undefined);
const mockDisconnect = jest.fn().mockResolvedValue(undefined);

jest.mock("../../src/market/broadcaster", () => ({
  initBroadcaster: jest.fn(() => ({
    broadcast: mockBroadcast,
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
    disconnect: mockDisconnect,
  })),
  getBroadcaster: jest.fn(() => ({
    broadcast: mockBroadcast,
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
    disconnect: mockDisconnect,
  })),
  RfpBroadcaster: jest.fn(),
}));

import supertest from "supertest";
import { buildApp } from "../../src/app";
import { FastifyInstance } from "fastify";
import { cleanDb, disconnectDb } from "../helpers/setup";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({ logger: false });
  await app.ready();
});

beforeEach(async () => {
  await cleanDb();
  mockBroadcast.mockClear();
});

afterAll(async () => {
  await cleanDb();
  await app.close();
  await disconnectDb();
});

const AGENTS_BASE = "/api/v1/agents";
const CAPS_BASE = "/api/v1/capabilities";
const RFP_BASE = "/api/v1/rfp";
const BIDS_BASE = "/api/v1/bids";

async function createBuyer(wallet = `0xbuyer_${Date.now()}`) {
  const res = await supertest(app.server)
    .post(AGENTS_BASE)
    .send({ name: "BuyerBot", type: "BUYER", walletAddress: wallet })
    .expect(201);
  return res.body;
}

async function createProvider(wallet = `0xprov_${Date.now()}`) {
  const res = await supertest(app.server)
    .post(AGENTS_BASE)
    .send({ name: "ProviderBot", type: "PROVIDER", walletAddress: wallet })
    .expect(201);
  return res.body;
}

async function createCapabilityFor(agentId: string) {
  const res = await supertest(app.server)
    .post(CAPS_BASE)
    .send({
      agentId,
      name: "Research Service",
      description: "Deep research",
      tags: ["research"],
      basePriceUsd: 20,
      avgLatencyMs: 500,
    })
    .expect(201);
  return res.body;
}

async function createRfpFor(buyerAgentId: string) {
  const res = await supertest(app.server)
    .post(RFP_BASE)
    .send({
      buyerAgentId,
      title: "Test RFP",
      description: "Need research",
      requiredCapabilityTags: ["research"],
      budgetMaxUsd: 100,
      deadlineMs: 10000,
    })
    .expect(201);
  return res.body;
}

describe("bids.routes", () => {
  // ─── Validation ──────────────────────────────────────────

  it("POST /bids on non-existent rfpId → 404", async () => {
    const provider = await createProvider();
    const cap = await createCapabilityFor(provider.id);

    const res = await supertest(app.server)
      .post(BIDS_BASE)
      .send({
        rfpId: "00000000-0000-0000-0000-000000000000",
        providerAgentId: provider.id,
        capabilityId: cap.id,
        offeredPriceUsd: 15,
        estimatedLatencyMs: 300,
      })
      .expect(404);

    expect(res.body.message).toMatch(/not found/i);
  });

  it("POST /bids with buyer submitting own RFP → 400", async () => {
    const buyer = await createBuyer();
    const rfp = await createRfpFor(buyer.id);

    // The buyer's agent type is BUYER, not PROVIDER — service catches this
    const res = await supertest(app.server)
      .post(BIDS_BASE)
      .send({
        rfpId: rfp.id,
        providerAgentId: buyer.id,
        capabilityId: "00000000-0000-0000-0000-000000000000",
        offeredPriceUsd: 10,
        estimatedLatencyMs: 100,
      })
      .expect(400);

    expect(res.body.message).toMatch(/provider/i);
  });

  // ─── Scoring flow ───────────────────────────────────────

  it("POST /bids/score-rfp/:rfpId returns scored bids sorted by score", async () => {
    const buyer = await createBuyer("0xbuyer_score");

    const provider1 = await createProvider("0xprov_score1");
    const provider2 = await createProvider("0xprov_score2");

    const cap1 = await createCapabilityFor(provider1.id);
    const cap2 = await createCapabilityFor(provider2.id);

    const rfp = await createRfpFor(buyer.id);

    // Submit two bids with different prices
    await supertest(app.server)
      .post(BIDS_BASE)
      .send({
        rfpId: rfp.id,
        providerAgentId: provider1.id,
        capabilityId: cap1.id,
        offeredPriceUsd: 50,
        estimatedLatencyMs: 200,
      })
      .expect(201);

    await supertest(app.server)
      .post(BIDS_BASE)
      .send({
        rfpId: rfp.id,
        providerAgentId: provider2.id,
        capabilityId: cap2.id,
        offeredPriceUsd: 20,
        estimatedLatencyMs: 100,
      })
      .expect(201);

    // Score the bids
    const res = await supertest(app.server)
      .post(`${BIDS_BASE}/score-rfp/${rfp.id}`)
      .expect(200);

    expect(res.body).toHaveLength(2);

    // Verify sorted by score descending
    expect(res.body[0].score).toBeGreaterThanOrEqual(res.body[1].score);

    // Each bid should have a score and scoreBreakdown
    for (const bid of res.body) {
      expect(typeof bid.score).toBe("number");
      expect(bid.scoreBreakdown).toBeDefined();
    }
  });
});
