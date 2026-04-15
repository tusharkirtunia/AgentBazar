import supertest from "supertest";
import { buildApp } from "../../src/app";
import { FastifyInstance } from "fastify";
import { cleanDb, disconnectDb } from "../helpers/setup";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({ logger: false });
  await app.ready();
});

beforeEach(async () => {
  await cleanDb();
});

afterAll(async () => {
  await cleanDb();
  await app.close();
  await disconnectDb();
});

const BASE = "/api/v1/agents";

describe("agents.routes", () => {
  describe("POST /agents", () => {
    it("returns 201 with correct body", async () => {
      const res = await supertest(app.server)
        .post(BASE)
        .send({
          name: "TestAgent",
          type: "PROVIDER",
          walletAddress: "0xroute_test_1",
        })
        .expect(201);

      expect(res.body).toMatchObject({
        name: "TestAgent",
        type: "PROVIDER",
        walletAddress: "0xroute_test_1",
        reputationScore: 0.5,
        active: true,
      });
      expect(res.body.id).toBeDefined();
      expect(res.body.createdAt).toBeDefined();
    });

    it("returns 409 for duplicate walletAddress", async () => {
      await supertest(app.server)
        .post(BASE)
        .send({
          name: "First",
          type: "BUYER",
          walletAddress: "0xdupe",
        })
        .expect(201);

      const res = await supertest(app.server)
        .post(BASE)
        .send({
          name: "Second",
          type: "PROVIDER",
          walletAddress: "0xdupe",
        })
        .expect(409);

      expect(res.body.message).toMatch(/wallet address already exists/i);
    });
  });

  describe("GET /agents/:id", () => {
    it("returns 400 for an invalid UUID", async () => {
      await supertest(app.server)
        .get(`${BASE}/not-a-uuid`)
        .expect(400);
    });

    it("returns 404 for a valid but non-existent UUID", async () => {
      const fakeId = "00000000-0000-0000-0000-000000000000";
      const res = await supertest(app.server)
        .get(`${BASE}/${fakeId}`)
        .expect(404);

      expect(res.body.message).toMatch(/not found/i);
    });
  });
});
