import { cleanDb, disconnectDb } from "../helpers/setup";
import { createAgent } from "../../src/modules/agents/agents.service";
import {
  createCapability,
  discoverCapabilities,
} from "../../src/modules/capabilities/capabilities.service";

beforeEach(async () => {
  await cleanDb();
});

afterAll(async () => {
  await cleanDb();
  await disconnectDb();
});

describe("capabilities.service", () => {
  describe("createCapability", () => {
    it("fails if agentId belongs to a BUYER", async () => {
      const buyer = await createAgent({
        name: "BuyerBot",
        type: "BUYER",
        walletAddress: "0xbuyer",
      });

      await expect(
        createCapability({
          agentId: buyer.id,
          name: "Research",
          description: "Deep research",
          tags: ["research"],
          pricingModel: "FLAT",
          basePriceUsd: 10,
          avgLatencyMs: 500,
          slaGuarantees: {},
        }),
      ).rejects.toThrow("Only PROVIDER agents can register capabilities");
    });
  });

  describe("discoverCapabilities", () => {
    // Seed a provider with multiple capabilities before each discover test
    async function seedCapabilities() {
      const provider = await createAgent({
        name: "ProviderBot",
        type: "PROVIDER",
        walletAddress: "0xprovider_discover",
      });

      const cap1 = await createCapability({
        agentId: provider.id,
        name: "Research Service",
        description: "Deep research",
        tags: ["research", "analysis"],
        basePriceUsd: 15.0,
        avgLatencyMs: 1000,
      });

      const cap2 = await createCapability({
        agentId: provider.id,
        name: "Summarization Service",
        description: "Text summarization",
        tags: ["summarization", "nlp"],
        basePriceUsd: 8.0,
        avgLatencyMs: 300,
      });

      const cap3 = await createCapability({
        agentId: provider.id,
        name: "Expensive Service",
        description: "Premium processing",
        tags: ["research", "premium"],
        basePriceUsd: 50.0,
        avgLatencyMs: 200,
      });

      return { provider, cap1, cap2, cap3 };
    }

    it("returns capabilities matching any of the requested tags", async () => {
      const { cap1, cap3 } = await seedCapabilities();

      const result = await discoverCapabilities({ tags: ["research"] });

      expect(result.total).toBe(2);
      const ids = result.data.map((c) => c.id);
      expect(ids).toContain(cap1.id);
      expect(ids).toContain(cap3.id);
    });

    it("respects maxPriceUsd filter", async () => {
      const { cap2 } = await seedCapabilities();

      const result = await discoverCapabilities({
        tags: ["research", "summarization", "nlp"],
        maxPriceUsd: 10.0,
      });

      // Only cap2 (8.0) is ≤ 10.0 among matching tags
      expect(result.total).toBe(1);
      expect(result.data[0].id).toBe(cap2.id);
    });

    it("respects minReputationScore filter", async () => {
      // Default reputation is 0.5
      const result1 = await seedCapabilities();
      void result1; // used to seed

      // All capabilities belong to an agent with score 0.5
      const above = await discoverCapabilities({
        minReputationScore: 0.6,
      });
      expect(above.total).toBe(0);

      const atOrBelow = await discoverCapabilities({
        minReputationScore: 0.5,
      });
      expect(atOrBelow.total).toBe(3);
    });
  });
});
