import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { createMemoryDatabase } from "../src/db/database.js";
import { runMigrations } from "../src/db/migrate.js";
import { retrieve } from "../src/rag/answer.js";
import { testConfig } from "./helpers.js";

it("keeps the whole answer when Gemini sends it in several parts", async () => {
  const database = createMemoryDatabase(),
    localStorageDir = await mkdtemp(join(tmpdir(), "kb-"));
  try {
    await runMigrations(database);
    const config = testConfig({ adminDevToken: "test-only", aiMode: "demo-rag", localStorageDir });
    const api = request(await createApp({ database, config })),
      auth = { "X-Admin-Token": "test-only" },
      root = "/api/admin/knowledge/",
      text = "The Kalye Shirt costs PHP 650 each, or PHP 580 each when you buy ten or more shirts.";
    const { body } = await api
      .post(root + "documents")
      .set(auth)
      .field("title", "Prices")
      .field("canonicalKey", "prices")
      .attach("file", Buffer.from(text), "prices.txt")
      .expect(200);
    await api.get(root + "jobs/" + body.jobId).set(auth).expect(200);
    await api.post(`${root}documents/${body.documentId}/activate`).set(auth).send(body).expect(200);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ candidates: [{ content: { parts: [{ text: "PHP 580 bawat isa kap" }, { text: "ag bumili ng 10.\n" }] } }] }),
    );
    // No Gemini key, so the search stays local and only the answer call is faked.
    const result = await retrieve(database, { ...config, aiMode: "rag" }, text);
    expect(result.answer).toBe("PHP 580 bawat isa kapag bumili ng 10.");
  } finally {
    vi.restoreAllMocks();
    await database.close();
    await rm(localStorageDir, { recursive: true, force: true });
  }
});
