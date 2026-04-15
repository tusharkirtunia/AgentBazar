import { FastifyInstance } from "fastify";
import {
  createAgent,
  getAgentById,
  getAgentStats,
  updateAgent,
} from "./agents.service";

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

const createAgentBodySchema = {
  type: "object" as const,
  required: ["name", "type", "walletAddress"],
  properties: {
    name: { type: "string", minLength: 1 },
    type: { type: "string", enum: ["BUYER", "PROVIDER", "ORCHESTRATOR"] },
    walletAddress: { type: "string", minLength: 1 },
    strategyConfig: { type: "object", default: {} },
  },
  additionalProperties: false,
};

const updateAgentBodySchema = {
  type: "object" as const,
  properties: {
    name: { type: "string", minLength: 1 },
    strategyConfig: { type: "object" },
    active: { type: "boolean" },
  },
  additionalProperties: false,
  minProperties: 1,
};

// ─── Route plugin ────────────────────────────────────────────

interface IdParam {
  id: string;
}

export default async function agentRoutes(fastify: FastifyInstance) {
  // POST /api/v1/agents
  fastify.post<{ Body: { name: string; type: "BUYER" | "PROVIDER" | "ORCHESTRATOR"; walletAddress: string; strategyConfig?: Record<string, unknown> } }>(
    "/",
    { schema: { body: createAgentBodySchema } },
    async (request, reply) => {
      const agent = await createAgent({
        ...request.body,
        strategyConfig: request.body.strategyConfig ?? {},
      });
      return reply.status(201).send(agent);
    },
  );

  // GET /api/v1/agents/:id
  fastify.get<{ Params: IdParam }>(
    "/:id",
    { schema: { params: idParamSchema } },
    async (request) => {
      return getAgentById(request.params.id);
    },
  );

  // GET /api/v1/agents/:id/stats
  fastify.get<{ Params: IdParam }>(
    "/:id/stats",
    { schema: { params: idParamSchema } },
    async (request) => {
      return getAgentStats(request.params.id);
    },
  );

  // PATCH /api/v1/agents/:id
  fastify.patch<{ Params: IdParam; Body: { name?: string; strategyConfig?: Record<string, unknown>; active?: boolean } }>(
    "/:id",
    { schema: { params: idParamSchema, body: updateAgentBodySchema } },
    async (request) => {
      return updateAgent(request.params.id, request.body);
    },
  );
}
