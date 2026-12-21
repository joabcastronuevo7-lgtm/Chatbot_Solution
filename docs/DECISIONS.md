# Kalsada — Decisions Log

## 2026-12-17 — Atlas (PM)
1. **No Docker** — owner instruction from previous session. Local development database uses `@electric-sql/pglite` (embedded Postgres, already in deps); production uses Supabase Postgres via `pg` + `DATABASE_URL`. Same SQL migrations run on both. (Minor decision, approved by Atlas.)
2. **Single catalogue source** — `shared/catalogue.json` holds the 13-gang roster, wardrobe looks, hideout tiers (capacities 3/5/7/9), currencies and FAQ. Both the website and the generated knowledge/handbook seed derive from it to prevent mismatches.
3. **Repo layout** — `web/` (React+TS+Vite), `backend/` (Express+TS), `shared/`, `docs/`, `scripts/`. Matches spec §7 (shared/ added for the catalogue).
4. **Provider SDKs** — `@google/genai` (Gemini), `@qdrant/js-client-rest` (Qdrant), `@supabase/supabase-js` (Auth/Storage). Model names configurable via env; preferred `gemini-3.5-flash-lite`, embeddings `gemini-embedding-001` @ 768 dims. Availability must be verified against the live account before claiming it works; never silently change the embedding model.
5. **Demo mode** — allowed for offline development, always clearly labeled in UI and API responses (`AI_MODE=demo`). Production RAG never silently falls back to canned answers.
6. **Owner art** — concept art copied from Downloads to `web/public/assets/source/` (owner-supplied, approved for use). Missing views use tasteful labeled placeholders, never claimed as screenshots.
7. **Team routing** — Forge owns `backend/`, Canvas owns `web/`, Hunter tests, Sentinel reviews. `shared/` and `docs/` coordinated by Atlas to avoid edit conflicts.

## 2026-12-17 — Atlas rulings on QA/review findings (minor decisions)
8. **Local dev defaults to demo** — `.env.example` sets `AI_MODE=demo` (local-first); production env must explicitly set `AI_MODE=rag`. Config code default stays `rag` (fail-honest in prod). Answers Hunter Q1.
9. **Dev CORS allows both `http://localhost:5173` and `http://127.0.0.1:5173`** (configurable list); docs pin `localhost`. Answers Hunter Q2.
10. **Oversized body → 413** — error handler must honor `error.status`; Hunter's bug-lock test assertion updated to expect 413 as part of the fix (Forge owns that one-line change; Hunter re-verifies). Answers Hunter Q3.
11. **Dev servers bind loopback** — no LAN exposure requested by owner; Vite `fs.deny` adds `**/.pglite/**` and `**/data/**`. Answers Sentinel's question.
12. **M3 pre-work (Sentinel F1, required)** — migration adds FK `active_version_id → knowledge_versions(id)`; activation transaction enforces same-document + `embedding_status='indexed'`.
13. **M3 local testability without credentials** — provider interfaces get clearly-labeled local fakes: deterministic 768-dim demo embedder + PGlite-backed vector store with cosine scoring, same interface as Qdrant. Real Gemini/Qdrant used when configured; responses/UI always label demo vector mode. Spec §2 permits labeled local mock mode; production never silently falls back.
14. **Admin auth interim** — M3 admin routes guarded by constant-time `ADMIN_DEV_TOKEN` header check (dev-only, labeled); Supabase JWT + role verification lands in M4. No admin route is public.
15. **Citation shape fixed now (Sentinel F7)** — `{sourceId, title, url, section, versionId}` persisted per answer.
16. **Tracked for M4/M5 (not now)** — Chatwoot idempotency keyed on sessionId (F2), retention/TTL job + documented policy (F6), Vercel proxy-hop verification for rate-limit key (F5).
## Codex continuation, 2026-12-17

- The existing .qoder/handoff.md and docs/ files remain canonical. No parallel root copies.
- Upload creates a draft. Browser job polling advances leased batches, and a separate worker can drain the queue. Explicit activation checks stored counts and document ownership. Chunk positions participate in point IDs because website sections can repeat identical text.
- Admin accepts a Supabase access token checked against admin_users. Local development tokens are disabled under production or Vercel. Ticket resubmission deduplicates identical requests within one session. A changed issue creates a separate ticket. Retry reuses checkpointed Chatwoot contact and conversation IDs.
2026-12-18 — Supabase replaces Chatwoot. The existing API authorizes ticket reads and writes. Realtime broadcasts only an empty refresh hint. Assignment is self-service for agents. No separate support server.
2026-12-21 — Lead capture added. Visitors give name and email voluntarily through "Get updates" in the chat, with required consent. One lead per chat session, and sending again corrects it. Agents delete leads by hand in /admin. No automatic expiry yet.
2026-12-21 — Crawler follows same-folder links on the approved origin only (10 pages, 10 MB, 12 seconds). Each answer cites the page it came from.
