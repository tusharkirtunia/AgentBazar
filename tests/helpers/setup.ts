import { PrismaClient } from "@prisma/client";

export const testPrisma = new PrismaClient();

/**
 * Deletes all rows from every table in the correct FK order.
 * Call in `beforeEach` / `afterAll` to guarantee test isolation.
 */
export async function cleanDb(): Promise<void> {
  await testPrisma.$transaction([
    testPrisma.settlementSplit.deleteMany(),
    testPrisma.settlement.deleteMany(),
    testPrisma.reputationEvent.deleteMany(),
    testPrisma.subcontract.deleteMany(),
    testPrisma.contract.deleteMany(),
    testPrisma.bid.deleteMany(),
    testPrisma.rfp.deleteMany(),
    testPrisma.capability.deleteMany(),
    testPrisma.governancePolicy.deleteMany(),
    testPrisma.agent.deleteMany(),
  ]);
}

/**
 * Disconnect the test PrismaClient. Call in a global afterAll.
 */
export async function disconnectDb(): Promise<void> {
  await testPrisma.$disconnect();
}
