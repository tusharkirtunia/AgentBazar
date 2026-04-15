import Fastify, { FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import sensible from "@fastify/sensible";
import prismaPlugin from "./plugins/prisma";
import agentRoutes from "./modules/agents/agents.routes";
import capabilityRoutes from "./modules/capabilities/capabilities.routes";
import rfpRoutes from "./modules/rfp/rfp.routes";
import bidRoutes from "./modules/bids/bids.routes";
import { getBroadcaster } from "./market/broadcaster";

// ─── Options ─────────────────────────────────────────────────

export interface AppOptions {
  logger?: boolean;
}

/**
 * Builds and returns a configured Fastify instance.
 * Registers global plugins (CORS, sensible error handling, Prisma)
 * and all route modules.
 */
export async function buildApp(
  opts: AppOptions = {},
): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ?? true,
    bodyLimit: 1_048_576, // 1 MB
  });

  // --- Plugins ---
  await app.register(cors, {
    origin: true, // reflect request origin (permissive for development)
  });

  await app.register(sensible);
  await app.register(prismaPlugin);

  // --- Broadcaster (attached for lifecycle management) ---
  try {
    const broadcaster = getBroadcaster();
    app.decorate("broadcaster", broadcaster);
    app.addHook("onClose", async () => {
      await broadcaster.disconnect();
    });
  } catch {
    // Broadcaster not initialised (e.g. test env) — routes still work
  }

  // --- Route modules ---
  await app.register(agentRoutes, { prefix: "/api/v1/agents" });
  await app.register(capabilityRoutes, { prefix: "/api/v1/capabilities" });
  await app.register(rfpRoutes, { prefix: "/api/v1/rfp" });
  await app.register(bidRoutes, { prefix: "/api/v1/bids" });

  // --- Health-check route ---
  app.get("/health", async (_request, _reply) => {
    return { status: "ok", timestamp: new Date().toISOString() };
  });

  return app;
}
