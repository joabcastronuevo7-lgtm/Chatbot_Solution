import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { Database } from "../db/database.js";
import { ipRateLimit, type RateLimiter } from "../middleware/rate-limit.js";
import { resolveSession } from "../services/sessions.js";

const leadInput = z
  .object({
    name: z.string().trim().min(1).max(80),
    email: z.string().trim().max(254).pipe(z.email()),
    interest: z.string().trim().max(200).optional(),
    consent: z.literal(true),
    sessionId: z.string().uuid().optional(),
    sessionToken: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  })
  .refine((v) => Boolean(v.sessionId) === Boolean(v.sessionToken), {
    message: "sessionId and sessionToken must be supplied together",
    path: ["sessionToken"],
  });

export function leadsRouter(
  config: AppConfig,
  database: Database,
  limiter: RateLimiter,
): Router {
  const router = Router();
  router.post(
    "/",
    ipRateLimit(
      limiter,
      "leads",
      config.ticketIpRateLimit,
      config.rateLimitWindowMs,
    ),
    async (request, response) => {
      const input = leadInput.parse(request.body);
      const session = await resolveSession(database, input);
      await database.query(
        `insert into leads(id,session_id,name,email,interest) values($1,$2,$3,$4,$5)
         on conflict(session_id) do update set name=excluded.name,email=excluded.email,interest=excluded.interest`,
        [
          randomUUID(),
          session.id,
          input.name,
          input.email,
          input.interest || null,
        ],
      );
      response.status(201).json({
        ok: true,
        sessionId: session.id,
        ...(session.token ? { sessionToken: session.token } : {}),
      });
    },
  );
  return router;
}
