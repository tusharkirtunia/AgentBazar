import { cleanDb, disconnectDb, testPrisma } from "../helpers/setup";
import {
  createAgent,
  getAgentStats,
} from "../../src/modules/agents/agents.service";

beforeEach(async () => {
  await cleanDb();
});

afterAll(async () => {
  await cleanDb();
  await disconnectDb();
});

describe("agents.service", () => {
  describe("createAgent", () => {
    it("creates an agent with default reputationScore 0.5", async () => {
      const agent = await createAgent({
        name: "TestAgent",
        type: "PROVIDER",
        walletAddress: "0xaaa111",
      });

      expect(agent).toBeDefined();
      expect(agent.id).toBeDefined();
      expect(agent.name).toBe("TestAgent");
      expect(agent.type).toBe("PROVIDER");
      expect(agent.reputationScore).toBe(0.5);
      expect(agent.active).toBe(true);

      // Verify it was persisted
      const fetched = await testPrisma.agent.findUnique({
        where: { id: agent.id },
      });
      expect(fetched).not.toBeNull();
      expect(fetched!.reputationScore).toBe(0.5);
    });

    it("fails if walletAddress already exists", async () => {
      await createAgent({
        name: "Agent1",
        type: "PROVIDER",
        walletAddress: "0xduplicate",
      });

      await expect(
        createAgent({
          name: "Agent2",
          type: "BUYER",
          walletAddress: "0xduplicate",
        }),
      ).rejects.toThrow("An agent with this wallet address already exists");
    });
  });

  describe("getAgentStats", () => {
    it("returns zeroed stats for a new agent", async () => {
      const agent = await createAgent({
        name: "FreshAgent",
        type: "BUYER",
        walletAddress: "0xfresh",
      });

      const stats = await getAgentStats(agent.id);

      expect(stats).toEqual({
        totalContracts: 0,
        winRate: 0,
        totalRevenue: 0,
      });
    });
  });
});
