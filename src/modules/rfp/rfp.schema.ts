import { z } from "zod";

// ─── Scoring weights sub-schema ──────────────────────────────

const scoringWeightsSchema = z.object({
  price: z.number().min(0).max(1),
  latency: z.number().min(0).max(1),
  reputation: z.number().min(0).max(1),
  slaReliability: z.number().min(0).max(1),
});

// ─── Create ──────────────────────────────────────────────────

export const createRfpInputSchema = z.object({
  buyerAgentId: z.string().uuid(),
  title: z.string().min(1, "title is required"),
  description: z.string().min(1, "description is required"),
  requiredCapabilityTags: z
    .array(z.string().min(1))
    .min(1, "at least 1 capability tag is required")
    .max(5, "at most 5 capability tags"),
  budgetMaxUsd: z.number().positive("budgetMaxUsd must be > 0"),
  deadlineMs: z
    .number()
    .int()
    .min(1000, "deadlineMs must be at least 1 000 ms")
    .max(3_600_000, "deadlineMs must be at most 3 600 000 ms"),
  scoringWeights: scoringWeightsSchema.optional(),
});

export type CreateRfpInput = z.input<typeof createRfpInputSchema>;
