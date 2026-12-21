# Kalsada setup and release checks

## Local

Use Node 24. Run `npm ci` in both backend and web. Preserve any existing backend/.env. For a new installation copy backend/.env.example to backend/.env and set a random ADMIN_DEV_TOKEN. Keep it out of Vite. Choose AI_MODE=demo for catalogue answers or demo-rag for deterministic local retrieval. For offline use leave all external service settings empty.

1. In backend run `npm run migrate`, `npm run seed` and `npm run dev`. In web run `npm run dev`. Use http://127.0.0.1:5173/admin and enter the local token.
2. Add backend/seed/output/kalsada-handbook.pdf as a public source with key handbook. Keep the job open through indexing and confirm activation. Closing the drawer pauses browser-driven processing. Reopen Versions and View job to resume. Alternatively stop the local API before running `npm run ingest:worker` against the same PGlite directory.
3. Ask about hideout tiers and inspect the citation. Upload a changed PDF under the same document. Check the prior answer before activation and the new one afterwards. Test rollback and archive. Use Support to create a ticket, reply in the dashboard and check replies in the same visitor session.
4. Run `npm test` in backend and `npm run build` in each project. Backend build is a TypeScript check. The server runs via tsx. For the isolated admin browser test run `node --import ../backend/node_modules/tsx/dist/loader.mjs tests-e2e/admin.mjs` in web with Chrome installed. Set CHROME_PATH for a custom location.

## Staging and production

Use separate Vercel projects rooted at backend and web with access to the shared directory. Keep production publication pending owner approval. Treat the included routing configuration as unverified until preview testing.

- Configure backend-only settings from .env.example. Set NODE_ENV=production, AI_MODE=rag and WEB_ORIGIN to the exact HTTPS frontend origin. Omit ADMIN_DEV_TOKEN. Supply DATABASE_URL for Supabase Postgres, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Create a private storage bucket matching SUPABASE_STORAGE_BUCKET. Restrict direct table access by anonymous and authenticated clients before adding data. Run migrations and seed from a trusted checkout using the target database connection.
- Create a confirmed agent in Supabase Auth. Insert its UUID into admin_users with role admin. Sign in at /admin with email and password.
- Set GEMINI_API_KEY, a supported GEMINI_MODEL and GEMINI_EMBEDDING_MODEL, QDRANT_URL, QDRANT_API_KEY and QDRANT_COLLECTION. Use a dedicated 768-dimensional cosine collection. Start with a fresh database and collection for live mode. Demo vectors cannot serve live retrieval.
- In web/.env and Vercel web settings set VITE_SUPABASE_URL to the same project URL and VITE_SUPABASE_PUBLISHABLE_KEY to its public publishable key. Migration 005 enables empty refresh broadcasts on support-updates. Allow public Realtime channels. Message text stays behind authenticated API routes.
- For crawling allow only controlled public HTTPS origins in CRAWL_ALLOWED_ORIGINS. Restrict outbound access to public destinations at the hosting layer. Redirects are rejected. Leave crawling disabled without egress controls. One crawl reads the submitted page and up to 9 pages it links to in the same folder.
- Apply migration 006 (leads) before deploying the backend that uses it. The dashboard reads the leads table, so it fails without the migration.
- Sample data for a crawl demo: crawl /sample-shop/index.html on the frontend origin and upload backend/seed/output/sample-price-list.pdf. The shop and prices are made up and labelled as a sample. Archive both sources after the demo so players do not get shop answers.
- Build web with VITE_API_ORIGIN set to the backend HTTPS origin. Verify /admin routing, /api/health, /api/ready, CORS, cold starts, shared catalogue inclusion and upload size/time limits on preview. Readiness alone does not verify provider connectivity.
- Keep the version drawer open through indexing and click Activate. No separate worker is required for the demo.
- Verify from two browsers. Ask an unanswered question, send the first reply in /admin to claim it, exchange replies and resolve it. Check that the visitor returns to chatbot mode.

