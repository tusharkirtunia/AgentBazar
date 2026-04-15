import { FastifyInstance } from "fastify";
import { createRfp, getRfpById, getRfpBids, awardRfp } from "./rfp.service";

const UUID_PATTERN =
  "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$";

// ─── JSON Schemas ────────────────────────────────────────────

const idParamSchema = {
  type: "object" as const,
  required: ["id"],
  properties: {
    id: { type: "string", pattern: UUID_PATTERN },
  },
};

const createRfpBodySchema = {
  type: "object" as const,
  required: [
    "buyerAgentId",
    "title",
    "description",
    "requiredCapabilityTags",
    "budgetMaxUsd",
    "deadlineMs",
  ],
  properties: {
    buyerAgentId: { type: "string", pattern: UUID_PATTERN },
    title: { type: "string", minLength: 1 },
    description: { type: "string", minLength: 1 },
    requiredCapabilityTags: {
      type: "array",
      items: { type: "string", minLength: 1 },
      minItems: 1,
      maxItems: 5,
    },
    budgetMaxUsd: { type: "number", exclusiveMinimum: 0 },
    deadlineMs: { type: "integer", minimum: 1000, maximum: 3_600_000 },
    scoringWeights: {
      type: "object",
      required: ["price", "latency", "reputation", "slaReliability"],
      properties: {
        price: { type: "number" },
        latency: { type: "number" },
        reputation: { type: "number" },
        slaReliability: { type: "number" },
      },
    },
  },
  additionalProperties: false,
};

const awardBodySchema = {
  type: "object" as const,
  properties: {
    bidId: { type: "string", pattern: UUID_PATTERN },
  },
  additionalProperties: false,
};

// ─── Route plugin ────────────────────────────────────────────

interface IdParam { id: string }

export default async function rfpRoutes(fastify: FastifyInstance) {
  // POST /api/v1/rfp
  fastify.post<{ Body: Record<string, unknown> }>(
    "/",
    { schema: { body: createRfpBodySchema } },
    async (request, reply) => {
      const rfp = await createRfp(request.body as any);
      return reply.status(201).send(rfp);
    },
  );

  // GET /api/v1/rfp/:id
  fastify.get<{ Params: IdParam }>(
    "/:id",
    { schema: { params: idParamSchema } },
    async (request) => {
      return getRfpById(request.params.id);
    },
  );

  // GET /api/v1/rfp/:id/bids
  fastify.get<{ Params: IdParam }>(
    "/:id/bids",
    { schema: { params: idParamSchema } },
    async (request) => {
      return getRfpBids(request.params.id);
    },
  );

  // POST /api/v1/rfp/:id/award
  fastify.post<{ Params: IdParam; Body: { bidId?: string } }>(
    "/:id/award",
    { schema: { params: idParamSchema, body: awardBodySchema } },
    async (request) => {
      return awardRfp(request.params.id, request.body?.bidId);
    },
  );
}
