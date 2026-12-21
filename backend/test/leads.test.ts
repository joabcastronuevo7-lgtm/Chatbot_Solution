import { afterEach, beforeEach, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { createMemoryDatabase, type Database } from "../src/db/database.js";
import { runMigrations } from "../src/db/migrate.js";
import { testConfig } from "./helpers.js";

let database: Database;
let app: Express;
const auth = { "X-Admin-Token": "testing" };
const lead = { name: "Mika", email: "mika@example.com", interest: "Launch date", consent: true };

beforeEach(async () => {
  database = createMemoryDatabase();
  await runMigrations(database);
  app = await createApp({ config: testConfig({ adminDevToken: "testing" }), database });
});
afterEach(() => database.close());

const leads = async () =>
  (await request(app).get("/api/admin/dashboard").set(auth).expect(200)).body.leads;

it("saves a lead, corrects it in the same session, lists it for admins and deletes it", async () => {
  const first = await request(app).post("/api/leads").send(lead).expect(201);
  const { sessionId, sessionToken } = first.body;
  await request(app)
    .post("/api/leads")
    .send({ ...lead, email: "mika.new@example.com", interest: "", sessionId, sessionToken })
    .expect(201);
  const [saved, ...others] = await leads();
  expect(others).toEqual([]);
  expect(saved).toMatchObject({ name: "Mika", email: "mika.new@example.com", interest: null });

  await request(app).get("/api/admin/dashboard").expect(403);
  await request(app).delete("/api/admin/leads/" + saved.id).expect(403);
  await request(app).delete("/api/admin/leads/" + saved.id).set(auth).expect(200);
  await request(app).delete("/api/admin/leads/" + saved.id).set(auth).expect(404);
  expect(await leads()).toEqual([]);
});

it("rejects a lead without consent, a valid email or valid session credentials", async () => {
  for (const bad of [{ consent: false }, { consent: undefined }, { email: "mika" }, { name: " " }])
    await request(app).post("/api/leads").send({ ...lead, ...bad }).expect(400);
  const { sessionId } = (await request(app).post("/api/leads").send(lead).expect(201)).body;
  await request(app)
    .post("/api/leads")
    .send({ ...lead, name: "Intruder", sessionId, sessionToken: "0".repeat(64) })
    .expect(401);
  expect((await leads()).map((x: { name: string }) => x.name)).toEqual(["Mika"]);
});
