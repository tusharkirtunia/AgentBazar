import { PrismaClient } from "@prisma/client";
import { RfpBroadcaster } from "../market/broadcaster";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
    broadcaster: RfpBroadcaster;
  }
}
