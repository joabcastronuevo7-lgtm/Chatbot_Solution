import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { extractSource } from "../src/knowledge/extract.js";

it("reads PDF text with the worker already loaded, because Vercel does not ship files found by a runtime path", async () => {
  expect(globalThis).toHaveProperty("pdfjsWorker.WorkerMessageHandler");
  const [page] = await extractSource(await readFile("seed/output/sample-price-list.pdf"), "pdf");
  expect(page?.text).toContain("Barkada Hoodie costs PHP 1,450 each");
});
