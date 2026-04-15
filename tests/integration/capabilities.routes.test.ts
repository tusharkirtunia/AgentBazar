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
});

afterAll(async () => {
  await cleanDb();
  await app.close();
  await disconnectDb();
});

const AGENTS_BASE = "/api/v1/agents";
const CAPS_BASE = "/api/v1/capabilities";

/** Helper: create an agent via the API and return the response body. */
async function createAgentViaApi(
  overrides: Partial<{ name: string; type: string; walletAddress: string }> = {},
) {
  const res = await supertest(app.server)
    .post(AGENTS_BASE)
    .send({
      name: overrides.name ?? "DefaultAgent",
      type: overrides.type ?? "PROVIDER",
      walletAddress: overrides.walletAddress ?? `0x${Date.now()}`,
    })
    .expect(201);
  return res.body;
}

describe("capabilities.routes", () => {
  describe("POST /capabilities", () => {
    it("returns 400 when agentId is a BUYER", async () => {
      const buyer = await createAgentViaApi({
        name: "BuyerBot",
        type: "BUYER",
        walletAddress: "0xcap_buyer",
      });

      const res = await supertest(app.server)
        .post(CAPS_BASE)
        .send({
          agentId: buyer.id,
          name: "Research",
          description: "Research service",
          tags: ["research"],
          basePriceUsd: 10,
          avgLatencyMs: 500,
        })
        .expect(400);

      expect(res.body.message).toMatch(/PROVIDER/i);
    });
  });

  describe("GET /capabilities", () => {
    async function seedCapabilities() {
      const provider = await createAgentViaApi({
        name: "ProviderBot",
        type: "PROVIDER",
        walletAddress: "0xcap_provider",
      });

      await supertest(app.server)
        .post(CAPS_BASE)
        .send({
          agentId: provider.id,
          name: "Research Service",
          description: "Deep research",
          tags: ["research", "analysis"],
          basePriceUsd: 15,
          avgLatencyMs: 1000,
        })
        .expect(201);

      await supertest(app.server)
        .post(CAPS_BASE)
        .send({
          agentId: provider.id,
          name: "Summarization Service",
          description: "Text summarization",
          tags: ["summarization", "nlp"],
          basePriceUsd: 8,
          avgLatencyMs: 300,
        })
        .expect(201);

      return provider;
    }

    it("returns capabilities matching a single tag", async () => {
      await seedCapabilities();

      const res = await supertest(app.server)
        .get(`${CAPS_BASE}?tags=research`)
        .expect(200);

      expect(res.body.total).toBe(1);
      expect(res.body.data[0].name).toBe("Research Service");
    });

    it("returns capabilities matching either of multiple tags", async () => {
      await seedCapabilities();

      const res = await supertest(app.server)
        .get(`${CAPS_BASE}?tags=research,summarization`)
        .expect(200);

      expect(res.body.total).toBe(2);
      const names = res.body.data.map((c: { name: string }) => c.name);
      expect(names).toContain("Research Service");
      expect(names).toContain("Summarization Service");
    });
  });
});
