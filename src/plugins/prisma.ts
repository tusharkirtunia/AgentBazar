import fp from "fastify-plugin";
import { FastifyInstance } from "fastify";
import { prisma } from "../db";

/**
 * Fastify plugin that decorates the instance with `prisma`.
 *
 * Usage in route handlers:
 *   fastify.prisma.agent.findMany()
 *
 * The client connects on startup and disconnects on close.
 */
export default fp(
  async function prismaPlugin(fastify: FastifyInstance) {
    await prisma.$connect();
    fastify.decorate("prisma", prisma);

    fastify.addHook("onClose", async () => {
      await prisma.$disconnect();
    });
  },
  {
    name: "prisma",
  },
);
