import { FastifyInstance } from "fastify";
import {
  createCapability,
  discoverCapabilities,
  getCapabilityById,
  deactivateCapability,
} from "./capabilities.service";

const UUID_PATTERN =
  "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$";

// ─── JSON Schemas for Fastify request validation ─────────────

const idParamSchema = {
  type: "object" as const,
  required: ["id"],
  properties: {
    id: { type: "string", pattern: UUID_PATTERN },
  },
};

const createCapabilityBodySchema = {
  type: "object" as const,
  required: [
    "agentId",
    "name",
    "description",
    "tags",
    "basePriceUsd",
    "avgLatencyMs",
  ],
  properties: {
    agentId: { type: "string", pattern: UUID_PATTERN },
    name: { type: "string", minLength: 1 },
    description: { type: "string", minLength: 1 },
    tags: {
      type: "array",
      items: { type: "string", minLength: 1 },
      minItems: 1,
      maxItems: 10,
    },
    pricingModel: {
      type: "string",
      enum: ["FLAT", "PER_UNIT", "DYNAMIC"],
      default: "FLAT",
    },
    basePriceUsd: { type: "number", exclusiveMinimum: 0 },
    avgLatencyMs: { type: "integer", exclusiveMinimum: 0 },
    slaGuarantees: { type: "object", default: {} },
  },
  additionalProperties: false,
};

const discoverQuerySchema = {
  type: "object" as const,
  properties: {
    tags: { type: "string" }, // comma-separated, parsed in handler
    maxPriceUsd: { type: "number" },
    minReputationScore: { type: "number" },
    limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
    offset: { type: "integer", minimum: 0, default: 0 },
  },
};

// ─── Route plugin ────────────────────────────────────────────

interface IdParam {
  id: string;
}

interface DiscoverQuery {
  tags?: string;
  maxPriceUsd?: number;
  minReputationScore?: number;
  limit?: number;
  offset?: number;
}

export default async function capabilityRoutes(fastify: FastifyInstance) {
  // POST /api/v1/capabilities
  fastify.post<{ Body: { agentId: string; name: string; description: string; tags: string[]; pricingModel?: string; basePriceUsd: number; avgLatencyMs: number; slaGuarantees?: Record<string, unknown> } }>(
    "/",
    { schema: { body: createCapabilityBodySchema } },
    async (request, reply) => {
      const capability = await createCapability({
        ...request.body,
        pricingModel: (request.body.pricingModel ?? "FLAT") as "FLAT" | "PER_UNIT" | "DYNAMIC",
        slaGuarantees: request.body.slaGuarantees ?? {},
      });
      return reply.status(201).send(capability);
    },
  );

  // GET /api/v1/capabilities
  fastify.get<{ Querystring: DiscoverQuery }>(
    "/",
    { schema: { querystring: discoverQuerySchema } },
    async (request) => {
      const { tags, maxPriceUsd, minReputationScore, limit, offset } =
        request.query;

      return discoverCapabilities({
        tags: tags ? tags.split(",").map((t) => t.trim()) : undefined,
        maxPriceUsd,
        minReputationScore,
        limit: limit ?? 20,
        offset: offset ?? 0,
      });
    },
  );

  // GET /api/v1/capabilities/:id
  fastify.get<{ Params: IdParam }>(
    "/:id",
    { schema: { params: idParamSchema } },
    async (request) => {
      return getCapabilityById(request.params.id);
    },
  );

  // DELETE /api/v1/capabilities/:id  (soft delete)
  fastify.delete<{ Params: IdParam }>(
    "/:id",
    { schema: { params: idParamSchema } },
    async (request, reply) => {
      const agentId = request.headers["x-agent-id"] as string | undefined;
      if (!agentId) {
        return reply.status(400).send({
          statusCode: 400,
          error: "Bad Request",
          message: "x-agent-id header is required",
        });
      }
      const result = await deactivateCapability(request.params.id, agentId);
      return reply.send(result);
    },
  );
}
