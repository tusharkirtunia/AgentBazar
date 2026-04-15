import { Prisma } from "@prisma/client";
import { prisma } from "../../db";
import { HttpError } from "../../utils/errors";
import type { CreateAgentInput, UpdateAgentInput, AgentStatsResponse } from "./agents.schema";

// ─── Create ──────────────────────────────────────────────────

export async function createAgent(input: CreateAgentInput) {
  try {
    return await prisma.agent.create({
      data: {
        name: input.name,
        type: input.type,
        walletAddress: input.walletAddress,
        strategyConfig: (input.strategyConfig ?? {}) as Prisma.InputJsonValue,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new HttpError(
        409,
        "An agent with this wallet address already exists",
      );
    }
    throw error;
  }
}

// ─── Read ────────────────────────────────────────────────────

export async function getAgentById(id: string) {
  const agent = await prisma.agent.findUnique({ where: { id } });
  if (!agent) {
    throw new HttpError(404, "Agent not found");
  }
  return agent;
}

// ─── Stats ───────────────────────────────────────────────────

export async function getAgentStats(id: string): Promise<AgentStatsResponse> {
  const agent = await prisma.agent.findUnique({ where: { id } });
  if (!agent) {
    throw new HttpError(404, "Agent not found");
  }

  const totalContracts = await prisma.contract.count({
    where: {
      OR: [{ buyerAgentId: id }, { providerAgentId: id }],
    },
  });

  const totalBids = await prisma.bid.count({
    where: { providerAgentId: id },
  });

  const wonBids = await prisma.bid.count({
    where: { providerAgentId: id, status: "AWARDED" },
  });

  const winRate = totalBids > 0 ? wonBids / totalBids : 0;

  const revenue = await prisma.settlementSplit.aggregate({
    where: { agentId: id },
    _sum: { amountUsd: true },
  });

  return {
    totalContracts,
    winRate,
    totalRevenue: revenue._sum.amountUsd ?? 0,
  };
}

// ─── Update ──────────────────────────────────────────────────

export async function updateAgent(id: string, input: UpdateAgentInput) {
  const agent = await prisma.agent.findUnique({ where: { id } });
  if (!agent) {
    throw new HttpError(404, "Agent not found");
  }

  return prisma.agent.update({
    where: { id },
    data: {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.active !== undefined && { active: input.active }),
      ...(input.strategyConfig !== undefined && {
        strategyConfig: input.strategyConfig as Prisma.InputJsonValue,
      }),
    },
  });
}

// ─── Deactivate ──────────────────────────────────────────────

export async function deactivateAgent(id: string) {
  const agent = await prisma.agent.findUnique({ where: { id } });
  if (!agent) {
    throw new HttpError(404, "Agent not found");
  }

  return prisma.agent.update({
    where: { id },
    data: { active: false },
  });
}
