import { Prisma } from "@prisma/client";
import { prisma } from "../../db";
import { HttpError } from "../../utils/errors";
import type {
  CreateCapabilityInput,
  DiscoverCapabilitiesQuery,
} from "./capabilities.schema";

// ─── Create ──────────────────────────────────────────────────

export async function createCapability(input: CreateCapabilityInput) {
  // Verify the agent exists and is a PROVIDER
  const agent = await prisma.agent.findUnique({
    where: { id: input.agentId },
  });

  if (!agent) {
    throw new HttpError(404, "Agent not found");
  }

  if (agent.type !== "PROVIDER") {
    throw new HttpError(
      400,
      "Only PROVIDER agents can register capabilities",
    );
  }

  return prisma.capability.create({
    data: {
      agentId: input.agentId,
      name: input.name,
      description: input.description,
      tags: input.tags,
      pricingModel: input.pricingModel ?? "FLAT",
      basePriceUsd: input.basePriceUsd,
      avgLatencyMs: input.avgLatencyMs,
      slaGuarantees: (input.slaGuarantees ?? {}) as Prisma.InputJsonValue,
    },
  });
}

// ─── Discover ────────────────────────────────────────────────

export async function discoverCapabilities(query: DiscoverCapabilitiesQuery) {
  const {
    tags,
    maxPriceUsd,
    minReputationScore,
    limit = 20,
    offset = 0,
  } = query;

  const where: Prisma.CapabilityWhereInput = {
    active: true,
    ...(tags &&
      tags.length > 0 && {
        tags: { hasSome: tags },
      }),
    ...(maxPriceUsd !== undefined && {
      basePriceUsd: { lte: maxPriceUsd },
    }),
    ...(minReputationScore !== undefined && {
      agent: { reputationScore: { gte: minReputationScore } },
    }),
  };

  const [data, total] = await Promise.all([
    prisma.capability.findMany({
      where,
      include: {
        agent: {
          select: {
            id: true,
            name: true,
            type: true,
            reputationScore: true,
          },
        },
      },
      take: limit,
      skip: offset,
      orderBy: { basePriceUsd: "asc" },
    }),
    prisma.capability.count({ where }),
  ]);

  return { data, total, limit, offset };
}

// ─── Get by ID ───────────────────────────────────────────────

export async function getCapabilityById(id: string) {
  const capability = await prisma.capability.findUnique({
    where: { id },
    include: {
      agent: {
        select: {
          id: true,
          name: true,
          type: true,
          reputationScore: true,
        },
      },
    },
  });

  if (!capability) {
    throw new HttpError(404, "Capability not found");
  }

  return capability;
}

// ─── Deactivate (soft delete) ────────────────────────────────

export async function deactivateCapability(id: string, agentId: string) {
  const capability = await prisma.capability.findUnique({ where: { id } });

  if (!capability) {
    throw new HttpError(404, "Capability not found");
  }

  if (capability.agentId !== agentId) {
    throw new HttpError(403, "You do not own this capability");
  }

  return prisma.capability.update({
    where: { id },
    data: { active: false },
  });
}
