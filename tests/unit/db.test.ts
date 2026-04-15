import { PrismaClient } from "@prisma/client";

describe("PrismaClient smoke test", () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = new PrismaClient();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("should connect and disconnect without errors", async () => {
    await expect(prisma.$connect()).resolves.not.toThrow();
  });

  it("should query the Agent table (empty)", async () => {
    const agents = await prisma.agent.findMany();
    expect(Array.isArray(agents)).toBe(true);
    expect(agents).toHaveLength(0);
  });
});
