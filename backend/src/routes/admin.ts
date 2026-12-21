import { Router } from "express";
import multer from "multer";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "../db/database.js";
import type { AppConfig } from "../config.js";
import { HttpError } from "../middleware/errors.js";
import { extractSource, normalizedContent } from "../knowledge/extract.js";
import { createStorage } from "../knowledge/storage.js";
import { advance, hash } from "../knowledge/indexer.js";
import { crawlSite } from "../knowledge/crawl.js";
import type {
  ExtractedSection,
  KnowledgeSourceType,
} from "../knowledge/types.js";

const limit = 10 * 1024 * 1024;
const uuid = z.string().uuid();
const conflict = () =>
  new HttpError(
    409,
    "CONFLICT",
    "Check the source key, document type and version status.",
  );
export function adminRouter(c: AppConfig, db: Database) {
  const r = Router(),
    k = Router();
  r.use(async (req, res, next) => {
    const token = req.get("X-Admin-Token") || "";
    if (
      process.env.NODE_ENV !== "production" &&
      !process.env.VERCEL &&
      c.adminDevToken &&
      timingSafeEqual(
        Buffer.from(hash(token)),
        Buffer.from(hash(c.adminDevToken)),
      )
    )
      res.locals.actor = "dev";
    else if (token && c.supabaseUrl && c.supabaseServiceRoleKey) {
      const { data } = await createClient(
        c.supabaseUrl,
        c.supabaseServiceRoleKey,
      ).auth.getUser(token);
      if (
        data.user &&
        (
          await db.query(
            "select 1 from admin_users where user_id=$1 and role='admin'",
            [data.user.id],
          )
        ).rowCount
      )
        res.locals.actor = data.user.id;
    }
    if (!res.locals.actor)
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Administrator credentials required.",
      );
    res.set("Cache-Control", "no-store");
    next();
  });
  r.use("/knowledge", k);
  k.get("/documents", async (_, res) => {
    res.json({
      documents: (
        await db.query(
          "select d.*,v.version_number,case when d.archived_at is not null then 'archived' when v.id is not null then 'active' else 'draft' end status from knowledge_documents d left join knowledge_versions v on v.id=d.active_version_id order by d.created_at desc",
        )
      ).rows,
    });
  });
  k.get("/documents/:id/versions", async (req, res) => {
    res.json({
      versions: (
        await db.query(
          `select v.id,version_number,embedding_status,extraction_status,expected_chunk_count,indexed_chunk_count,v.created_at,activated_at,j.id job_id,j.status job_status,j.error from knowledge_versions v left join ingestion_jobs j on j.version_id=v.id where document_id=$1 order by version_number desc`,
          [uuid.parse(req.params.id)],
        )
      ).rows,
    });
  });
  k.post(
    ["/documents", "/documents/:id/versions", "/documents/:id/crawl"],
    multer({ limits: { fileSize: limit, fields: 6, files: 1 } }).single("file"),
    async (req, res) => {
      const existing = uuid.optional().parse(req.params.id);
      const id = existing || randomUUID(),
        vid = randomUUID(),
        jid = randomUUID();
      const type: KnowledgeSourceType | undefined = req.file
        ? new Map<string, KnowledgeSourceType>([
            ["txt", "text"],
            ["pdf", "pdf"],
            ["md", "markdown"],
            ["markdown", "markdown"],
            ["docx", "docx"],
          ]).get(req.file.originalname.split(".").pop()!.toLowerCase())
        : "website";
      if (!type) throw new HttpError(400, "FORMAT", "Unsupported format");
      let bytes = req.file?.buffer,
        url: string | null = null,
        crawled: ExtractedSection[] | undefined,
        message: string | undefined;
      if (!bytes) {
        const site = await crawlSite(
          z.string().url().parse(req.body?.url),
          c.crawlAllowedOrigins,
        );
        url = site.pages[0]!.url;
        crawled = site.sections;
        message = `Pages read: ${site.pages.length}. Linked pages skipped: ${site.skipped}.`;
        bytes = Buffer.from(JSON.stringify(site.pages));
      }
      if (
        !bytes.length ||
        (type === "pdf" &&
          !bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) ||
        (type === "docx" &&
          bytes.subarray(0, 4).toString("hex") !== "504b0304") ||
        (["markdown", "text"].includes(type) &&
          (bytes.includes(0) || bytes.toString().includes("\uFFFD")))
      )
        throw new HttpError(422, "FORMAT", "Invalid file content.");
      const sections =
        crawled ??
        (await extractSource(bytes, type, url).catch(() => {
          throw new HttpError(422, "EXTRACT", "Cannot extract readable text.");
        }));
      if (!sections.length)
        throw new HttpError(422, "EXTRACT", "Cannot extract readable text.");
      const digest = hash(normalizedContent(sections)),
        key = id + "/" + vid;
      const result = await db.transaction(async (t) => {
        if (!existing) {
          const title = z.string().trim().min(1).max(200).parse(req.body.title),
            canonical = z
              .string()
              .trim()
              .regex(/^[a-z0-9_.-]{1,120}$/i)
              .parse(req.body.canonicalKey)
              .toLowerCase();
          if (
            !(
              await t.query(
                "insert into knowledge_documents(id,document_uuid,title,canonical_key,source_type,source_uri,visibility) values($1,$1,$2,$3,$4,$5,'public') on conflict do nothing",
                [id, title, canonical, type, url],
              )
            ).rowCount
          )
            throw conflict();
        }
        if (
          !(
            await t.query(
              "select id from knowledge_documents where id=$1 and source_type=$2 for update",
              [id, type],
            )
          ).rowCount
        )
          throw conflict();
        const [old] = (
          await t.query<{ id: string }>(
            "select id from knowledge_versions where document_id=$1 and content_sha256=$2",
            [id, digest],
          )
        ).rows;
        if (old)
          return {
            documentId: id,
            versionId: old.id,
            duplicate: true,
            message: "Identical content already exists.",
          };
        await createStorage(c).put(key, bytes!, "application/octet-stream");
        await t.query(
          `insert into knowledge_versions(id,document_id,version_number,storage_key,content_sha256,extracted_sections,extraction_status,embedding_status) select $1,$2,coalesce(max(version_number),0)+1,$3,$4,$5,'extracted','pending' from knowledge_versions where document_id=$2`,
          [vid, id, key, digest, JSON.stringify(sections)],
        );
        await t.query(
          "insert into ingestion_jobs(id,version_id,step,status) values($1,$2,'embed','queued')",
          [jid, vid],
        );
        return { documentId: id, versionId: vid, jobId: jid, message };
      });
      res.json({ ...result, document: { id } });
    },
  );
  k.get("/jobs/:id", async (req, res) => {
    const id = uuid.parse(req.params.id);
    await advance(db, c, id);
    res.json(
      (
        await db.query(
          "select *,attempts<max_attempts retryable from ingestion_jobs where id=$1",
          [id],
        )
      ).rows[0] ?? {},
    );
  });
  k.post("/jobs/:id/retry", async (req, res) => {
    const id = uuid.parse(req.params.id);
    if (
      !(
        await db.query(
          "update ingestion_jobs set status='queued',error=null where id=$1 and status='failed' and attempts<max_attempts",
          [id],
        )
      ).rowCount
    )
      throw conflict();
    res.json({ jobId: id });
  });
  k.post("/documents/:id/:action", async (req, res) => {
    const id = uuid.parse(req.params.id),
      action = z
        .enum(["archive", "activate", "rollback"])
        .parse(req.params.action);
    const vid = action === "archive" ? null : uuid.parse(req.body.versionId);
    await db.transaction(async (t) => {
      await t.query(
        "select id from knowledge_documents where id=$1 for update",
        [id],
      );
      if (vid) {
        const settings =
          c.aiMode === "demo-rag"
            ? { ...c, geminiApiKey: "", qdrantUrl: "" }
            : c;
        const store = createVectorStore(settings, db, createEmbedder(settings));
        const [v] = (
          await t.query<{ expected_chunk_count: number }>(
            "select expected_chunk_count from knowledge_versions where document_id=$1 and id=$2 and embedding_status='indexed'",
            [id, vid],
          )
        ).rows;
        if (!v) throw conflict();
        const count =
          store.kind === "local-demo"
            ? (
                await t.query<{ n: number }>(
                  "select count(*)::int n from knowledge_vectors where version_id=$1 and store_key=$2",
                  [vid, store.identity],
                )
              ).rows[0]?.n
            : await store.countVersion(vid);
        if (count !== v.expected_chunk_count) throw conflict();
      }
      if (
        vid &&
        !(
          await t.query(
            "update knowledge_versions set activated_at=now() where id=$1 and document_id=$2 and embedding_status='indexed' and indexed_chunk_count=expected_chunk_count and indexed_chunk_count>0 and ($3='activate' or activated_at is not null)",
            [vid, id, action],
          )
        ).rowCount
      )
        throw conflict();
      await t.query(
        "update knowledge_documents set active_version_id=$2,archived_at=case when $2::uuid is null then now() end,updated_at=now() where id=$1",
        [id, vid],
      );
      await t.query(
        "insert into knowledge_audit(id,actor_id,action,document_id,version_id) values($1,$2,$3,$4,$5)",
        [randomUUID(), res.locals.actor, action, id, vid],
      );
    });
    res.json({ documentId: id });
  });
  r.get("/dashboard", async (_, res) => {
    const tickets = (
      await db.query(
        `select t.id, subject, issue, status, assigned_to, username, t.created_at,
          coalesce((select max(created_at) from ticket_replies where ticket_id=t.id),t.created_at) as activity,
          case when transcript_consent then (
            select json_agg(json_build_object('role',role,'content',content) order by created_at)
            from messages where session_id=t.session_id and created_at<=t.created_at and role in ('user','assistant')
          ) end as transcript,
          array(select author_type || ': ' || body from ticket_replies
                where ticket_id=t.id order by created_at,id) as replies
        from tickets t order by (status='resolved'),activity desc limit 50`,
      )
    ).rows;
    const leads = (
      await db.query(
        "select id,name,email,interest,created_at from leads order by created_at desc limit 200",
      )
    ).rows;
    res.json({
      tickets,
      leads,
      actor: res.locals.actor,
      mode: c.aiMode,
      ...(
        await db.query<{
          messages: number;
          resolvedCount: number;
          resolvedThrough: string;
        }>(`
        select (select count(*)::int from messages) as messages,
               count(*)::int as "resolvedCount",
               to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "resolvedThrough"
        from tickets where status='resolved'
      `)
      ).rows[0],
    });
  });
  r.get("/conversations", async (_, res) => {
    res.json(
      (
        await db.query(
          "select session_id,count(*) messages,max(created_at) latest from messages group by session_id order by latest desc limit 100",
        )
      ).rows,
    );
  });
  r.get("/conversations/:id", async (req, res) => {
    res.json(
      (
        await db.query(
          "select role,content,created_at,citations from messages where session_id=$1 order by created_at",
          [uuid.parse(req.params.id)],
        )
      ).rows,
    );
  });
  r.delete("/leads/:id", async (req, res) => {
    const result = await db.query("delete from leads where id=$1", [
      uuid.parse(req.params.id),
    ]);
    if (!result.rowCount)
      throw new HttpError(404, "LEAD_NOT_FOUND", "Lead not found.");
    res.json({ deleted: 1 });
  });
  r.delete("/tickets/resolved", async (req, res) => {
    const through = z.string().datetime().parse(req.query.through);
    const result = await db.query(
      "delete from tickets where status='resolved' and updated_at <= $1::timestamptz",
      [through],
    );
    res.json({ deleted: result.rowCount });
  });
  r.delete("/tickets/:id", async (req, res) => {
    const result = await db.query(
      "delete from tickets where id=$1 and status='resolved'",
      [uuid.parse(req.params.id)],
    );
    if (!result.rowCount)
      throw new HttpError(
        409,
        "NOT_RESOLVED",
        "Ticket is missing or no longer resolved.",
      );
    res.json({ deleted: 1 });
  });
  r.post("/tickets/:id/reply", async (req, res) => {
    const body = z.string().trim().min(1).max(2000).parse(req.body.body);
    const saved = await db.query(
      `with claimed as (
        update tickets set status='assigned', assigned_to=$4, updated_at=now()
        where id=$2 and status <> 'resolved' and (assigned_to is null or assigned_to=$4)
        returning id
      )
      insert into ticket_replies(id,ticket_id,author_type,body)
      select $1,id,'agent',$3 from claimed returning id`,
      [randomUUID(), uuid.parse(req.params.id), body, res.locals.actor],
    );
    if (!saved.rowCount)
      throw new HttpError(
        409,
        "CLOSED",
        "Ticket resolved or assigned to another agent.",
      );
    res.json({ ok: true });
  });
  r.post("/tickets/:id/status", async (req, res) => {
    const status = z
      .enum(["assigned", "resolved", "open"])
      .parse(req.body.body);
    const saved = await db.query(
      "update tickets set status=$2,assigned_to=case when $2='open' then null else $3 end,updated_at=now() where id=$1 and (assigned_to is null or assigned_to=$3) returning id",
      [uuid.parse(req.params.id), status, res.locals.actor],
    );
    if (!saved.rowCount)
      throw new HttpError(
        409,
        "ASSIGNED",
        "Ticket unavailable or assigned to another agent.",
      );
    res.json({ ok: true });
  });
  k.delete("/documents/:id", async (req, res) => {
    const id = uuid.parse(req.params.id);
    const settings =
      c.aiMode === "demo-rag" ? { ...c, geminiApiKey: "", qdrantUrl: "" } : c;
    const store = createVectorStore(settings, db, createEmbedder(settings));
    const storage = createStorage(c);
    await db.query(
      "update knowledge_documents set active_version_id=null,archived_at=now() where id=$1",
      [id],
    );
    const versions = await db.query<{ id: string; storage_key: string }>(
      "select id,storage_key from knowledge_versions where document_id=$1",
      [id],
    );
    for (const v of versions.rows) {
      await store.deleteVersion(v.id);
      if (v.storage_key) await storage.remove(v.storage_key);
    }
    await db.query("delete from knowledge_documents where id=$1", [id]);
    res.json({ ok: true });
  });
  return r;
}
import { createVectorStore } from "../rag/vector-store.js";
import { createEmbedder } from "../rag/embeddings.js";
