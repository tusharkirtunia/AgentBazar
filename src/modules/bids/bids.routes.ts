import { FastifyInstance } from "fastify";
import { submitBid, scoreRfpBids, getBidById } from "./bids.service";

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

const rfpIdParamSchema = {
  type: "object" as const,
  required: ["rfpId"],
  properties: {
    rfpId: { type: "string", pattern: UUID_PATTERN },
  },
};

const createBidBodySchema = {
  type: "object" as const,
  required: [
    "rfpId",
    "providerAgentId",
    "capabilityId",
    "offeredPriceUsd",
    "estimatedLatencyMs",
  ],
  properties: {
    rfpId: { type: "string", pattern: UUID_PATTERN },
    providerAgentId: { type: "string", pattern: UUID_PATTERN },
    capabilityId: { type: "string", pattern: UUID_PATTERN },
    offeredPriceUsd: { type: "number", exclusiveMinimum: 0 },
    estimatedLatencyMs: { type: "integer", exclusiveMinimum: 0 },
    slaTerms: { type: "object", default: {} },
    message: { type: "string" },
  },
  additionalProperties: false,
};

// ─── Route plugin ────────────────────────────────────────────

interface IdParam { id: string }
interface RfpIdParam { rfpId: string }

export default async function bidRoutes(fastify: FastifyInstance) {
  // POST /api/v1/bids
  fastify.post<{ Body: Record<string, unknown> }>(
    "/",
    { schema: { body: createBidBodySchema } },
    async (request, reply) => {
      const bid = await submitBid(request.body as any);
      return reply.status(201).send(bid);
    },
  );

  // GET /api/v1/bids/:id
  fastify.get<{ Params: IdParam }>(
    "/:id",
    { schema: { params: idParamSchema } },
    async (request) => {
      return getBidById(request.params.id);
    },
  );

  // POST /api/v1/bids/score-rfp/:rfpId
  fastify.post<{ Params: RfpIdParam }>(
    "/score-rfp/:rfpId",
    { schema: { params: rfpIdParamSchema } },
    async (request) => {
      return scoreRfpBids(request.params.rfpId);
    },
  );
}
