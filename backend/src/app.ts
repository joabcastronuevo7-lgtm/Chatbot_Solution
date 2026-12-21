import { adminRouter } from "./routes/admin.js";
import express, { type Express } from "express";
import { loadCatalogue, type Catalogue } from "./catalogue/load.js";
import type { AppConfig } from "./config.js";
import type { Database } from "./db/database.js";
import { errorHandler, notFoundHandler } from "./middleware/errors.js";
import { RateLimiter } from "./middleware/rate-limit.js";
import { corsMiddleware, securityHeaders } from "./middleware/security.js";
import { Providers } from "./providers/index.js";
import { chatRouter } from "./routes/chat.js";
import { healthRouter } from "./routes/health.js";
import { leadsRouter } from "./routes/leads.js";
import { ticketsRouter } from "./routes/tickets.js";

export interface AppOptions {
  config: AppConfig;
  database: Database;
  providers?: Providers;
  catalogue?: Catalogue;
  rateLimiter?: RateLimiter;
}

export async function createApp(options: AppOptions): Promise<Express> {
  const catalogue = options.catalogue ?? (await loadCatalogue());
  const providers = options.providers ?? new Providers(options.config);
  const limiter = options.rateLimiter ?? new RateLimiter();
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(securityHeaders);
  app.use(corsMiddleware(options.config.webOrigins));
  app.use(express.json({ limit: "32kb", strict: true }));

  app.use("/api", healthRouter(options.config, options.database, providers));
  app.use(
    "/api/chat",
    chatRouter(options.config, options.database, providers, catalogue, limiter),
  );
  app.use(
    "/api/tickets",
    ticketsRouter(options.config, options.database, limiter),
  );
  app.use("/api/leads", leadsRouter(options.config, options.database, limiter));
  app.use("/api/admin", adminRouter(options.config, options.database));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
