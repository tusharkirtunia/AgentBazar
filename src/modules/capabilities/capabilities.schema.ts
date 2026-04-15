import { z } from "zod";

// ─── Create ──────────────────────────────────────────────────

export const createCapabilityInputSchema = z.object({
  agentId: z.string().uuid("agentId must be a valid UUID"),
  name: z.string().min(1, "name is required"),
  description: z.string().min(1, "description is required"),
  tags: z
    .array(z.string().min(1))
    .min(1, "at least 1 tag is required")
    .max(10, "at most 10 tags allowed"),
  pricingModel: z
    .enum(["FLAT", "PER_UNIT", "DYNAMIC"])
    .optional()
    .default("FLAT"),
  basePriceUsd: z.number().positive("basePriceUsd must be > 0"),
  avgLatencyMs: z
    .number()
    .int("avgLatencyMs must be an integer")
    .positive("avgLatencyMs must be > 0"),
  slaGuarantees: z.record(z.unknown()).optional().default({}),
});

export type CreateCapabilityInput = z.input<typeof createCapabilityInputSchema>;

// ─── Discover query ─────────────────────────────────────────

export const discoverCapabilitiesQuerySchema = z.object({
  tags: z.array(z.string().min(1)).optional(),
  maxPriceUsd: z.number().positive().optional(),
  minReputationScore: z.number().min(0).max(1).optional(),
  limit: z.number().int().min(1).max(100).optional().default(20),
  offset: z.number().int().min(0).optional().default(0),
});

export type DiscoverCapabilitiesQuery = z.input<
  typeof discoverCapabilitiesQuerySchema
>;
