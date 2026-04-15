import { z } from "zod";

// ─── Create ──────────────────────────────────────────────────

export const createAgentInputSchema = z.object({
  name: z.string().min(1, "name is required"),
  type: z.enum(["BUYER", "PROVIDER", "ORCHESTRATOR"]),
  walletAddress: z.string().min(1, "walletAddress is required"),
  strategyConfig: z.record(z.unknown()).optional().default({}),
});

export type CreateAgentInput = z.input<typeof createAgentInputSchema>;

// ─── Update ──────────────────────────────────────────────────

export const updateAgentInputSchema = z.object({
  name: z.string().min(1).optional(),
  strategyConfig: z.record(z.unknown()).optional(),
  active: z.boolean().optional(),
});

export type UpdateAgentInput = z.infer<typeof updateAgentInputSchema>;

// ─── Stats response ─────────────────────────────────────────

export const agentStatsResponseSchema = z.object({
  totalContracts: z.number().int().min(0),
  winRate: z.number().min(0).max(1),
  totalRevenue: z.number().min(0),
});

export type AgentStatsResponse = z.infer<typeof agentStatsResponseSchema>;
