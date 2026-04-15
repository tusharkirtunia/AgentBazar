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
const RFP_BASE = "/api/v1/rfp";

/** Create a BUYER agent via the API. */
async function createBuyer(wallet = `0xbuyer_${Date.now()}`) {
  const res = await supertest(app.server)
    .post(AGENTS_BASE)
    .send({ name: "BuyerBot", type: "BUYER", walletAddress: wallet })
    .expect(201);
  return res.body;
}

describe("rfp.routes", () => {
  // ─── Validation ──────────────────────────────────────────

  it("POST /rfp with invalid scoringWeights sum → 400", async () => {
    const buyer = await createBuyer();

    const res = await supertest(app.server)
      .post(RFP_BASE)
      .send({
        buyerAgentId: buyer.id,
        title: "Test RFP",
        description: "Test desc",
        requiredCapabilityTags: ["research"],
        budgetMaxUsd: 100,
        deadlineMs: 5000,
        scoringWeights: {
          price: 0.5,
          latency: 0.5,
          reputation: 0.5,
          slaReliability: 0.5, // sum = 2.0
        },
      })
      .expect(400);

    expect(res.body.message).toMatch(/sum to 1/i);
  });

  // ─── Broadcasting ────────────────────────────────────────

  it("POST /rfp broadcasts to Redis", async () => {
    const buyer = await createBuyer();

    const res = await supertest(app.server)
      .post(RFP_BASE)
      .send({
        buyerAgentId: buyer.id,
        title: "Broadcast Test",
        description: "Should broadcast",
        requiredCapabilityTags: ["research", "nlp"],
        budgetMaxUsd: 50,
        deadlineMs: 10000,
      })
      .expect(201);

    expect(mockBroadcast).toHaveBeenCalledTimes(1);
    expect(mockBroadcast).toHaveBeenCalledWith(
      expect.objectContaining({
        id: res.body.id,
        requiredCapabilityTags: ["research", "nlp"],
      }),
    );
  });

  // ─── Award with no bids ──────────────────────────────────

  it("POST /rfp/:id/award with no bids → 422", async () => {
    const buyer = await createBuyer();

    const rfpRes = await supertest(app.server)
      .post(RFP_BASE)
      .send({
        buyerAgentId: buyer.id,
        title: "No Bids RFP",
        description: "Nobody will bid",
        requiredCapabilityTags: ["obscure"],
        budgetMaxUsd: 10,
        deadlineMs: 5000,
      })
      .expect(201);

    const res = await supertest(app.server)
      .post(`${RFP_BASE}/${rfpRes.body.id}/award`)
      .send({})
      .expect(422);

    expect(res.body.message).toMatch(/no bids/i);
  });

  // ─── Bid count in GET ────────────────────────────────────

  it("GET /rfp/:id includes bidCount", async () => {
    const buyer = await createBuyer();

    const rfpRes = await supertest(app.server)
      .post(RFP_BASE)
      .send({
        buyerAgentId: buyer.id,
        title: "Count Bids RFP",
        description: "Check bid count",
        requiredCapabilityTags: ["dev"],
        budgetMaxUsd: 100,
        deadlineMs: 10000,
      })
      .expect(201);

    const getRes = await supertest(app.server)
      .get(`${RFP_BASE}/${rfpRes.body.id}`)
      .expect(200);

    expect(getRes.body.bidCount).toBe(0);
    expect(getRes.body.topBidScore).toBeNull();
  });
});
