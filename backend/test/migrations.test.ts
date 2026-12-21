import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMemoryDatabase, type Database } from "../src/db/database.js";
import { runMigrations } from "../src/db/migrate.js";

let database: Database;

beforeEach(() => {
  database = createMemoryDatabase();
});

afterEach(async () => {
  await database.close();
});

describe("migrations", () => {
  it("applies the schema and is idempotent when run twice", async () => {
    const first = await runMigrations(database);
    const second = await runMigrations(database);
    expect(first).toEqual(["001_init.sql", "002_active_version_fk.sql","003_knowledge_vectors.sql","004_ticket_contact.sql","005_support.sql","006_leads.sql"]);
    expect(second).toEqual([]);
    const migrations = await database.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM schema_migrations",
    );
    expect(migrations.rows[0]?.count).toBe(6);
    const tables = await database.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM information_schema.tables WHERE table_schema = 'public'",
    );
    expect(tables.rows[0]?.count).toBeGreaterThanOrEqual(10);
  });
});

