import { z } from "zod";

export const createBidInputSchema = z.object({
  rfpId: z.string().uuid("rfpId must be a valid UUID"),
  providerAgentId: z.string().uuid("providerAgentId must be a valid UUID"),
  capabilityId: z.string().uuid("capabilityId must be a valid UUID"),
  offeredPriceUsd: z.number().positive("offeredPriceUsd must be > 0"),
  estimatedLatencyMs: z
    .number()
    .int("estimatedLatencyMs must be an integer")
    .positive("estimatedLatencyMs must be > 0"),
  slaTerms: z.record(z.unknown()).optional().default({}),
  message: z.string().optional(),
});

export type CreateBidInput = z.input<typeof createBidInputSchema>;
