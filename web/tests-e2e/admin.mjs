import { chromium } from "playwright";
import { createServer } from "vite";
import { createApp } from "../../backend/src/app.ts";
import { createMemoryDatabase } from "../../backend/src/db/database.ts";
import { runMigrations } from "../../backend/src/db/migrate.ts";
import { testConfig } from "../../backend/test/helpers.ts";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const database = createMemoryDatabase(),
  adminDevToken = randomUUID(),
  localStorageDir = await mkdtemp(join(tmpdir(), "kalsada-"));
let browser, server, vite;
try {
  await runMigrations(database);
  const origin = "http://127.0.0.1:5196";
  const app = await createApp({
    database,
    config: testConfig({
      webOrigins: [origin],
      adminDevToken,
      localStorageDir,
      aiMode: "demo-rag",
    }),
  });
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  process.env.VITE_API_ORIGIN = "http://127.0.0.1:" + server.address().port;
  vite = await createServer({
    server: { host: "127.0.0.1", port: 5196, strictPort: true },
  });
  await vite.listen();
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
  });
  const p = await browser.newPage();
  p.setDefaultTimeout(25000);
  p.on("pageerror", (e) => console.error(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  await p.goto(origin + "/admin", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await p.fill("#admin-token", adminDevToken);
  await p.click("button[type=submit]");
  await p.getByRole("link", { name: "Knowledge" }).click();
  await p.getByRole("button", { name: "Add source" }).click();
  await p.fill("#source-title", "Policy");
  await p.fill("#canonical-key", "policy");
  await p.setInputFiles("#source-file", {
    name: "policy.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "Refund policy allows returns for 30 days after purchase.",
    ),
  });
  await p.click("dialog button[type=submit]");
  await p.getByRole("button", { name: "Activate", exact: true }).click();
  await p
    .locator("dialog")
    .last()
    .getByRole("button", { name: "Activate version", exact: true })
    .click();
  await p.getByText("Version 1 is live.").waitFor();
  console.log("Admin login, upload, indexing and activation passed");
} finally {
  await browser?.close();
  await vite?.close();
  server?.close();
  await database.close();
  await rm(localStorageDir, { recursive: true, force: true });
}
