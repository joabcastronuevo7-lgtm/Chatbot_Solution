import { supabase, useSupportUpdates } from "../lib/support";
import { useCallback, useEffect, useState } from "react";
import AdminLogin from "../features/admin/AdminLogin";
import ConfirmDialog from "../features/admin/ConfirmDialog";
import VersionDrawer from "../features/admin/VersionDrawer";
import SourceForm from "../features/admin/SourceForm";
import { adminRequest, listKnowledgeDocuments } from "../lib/adminApi";
import type { KnowledgeDocument } from "../types/knowledge";
import "./admin.css";

import LeadList, { type Lead } from "../features/admin/LeadList";
import SupportInbox, { type Ticket } from "../features/admin/SupportInbox";
export default function Admin() {
  const [token, login] = useState("");
  useEffect(() => {
    const sub = supabase?.auth.onAuthStateChange((_, session) =>
      login(session?.access_token || ""),
    );
    return () => sub?.data.subscription.unsubscribe();
  }, []);
  return (
    <div className="operations">
      {token ? (
        <Workspace
          token={token}
          logout={() => {
            login("");
            void supabase?.auth.signOut({ scope: "local" });
          }}
        />
      ) : (
        <AdminLogin onAuthenticate={login} />
      )}
    </div>
  );
}
function Workspace({ token, logout }: { token: string; logout: () => void }) {
  const [docs, setDocs] = useState<KnowledgeDocument[]>([]);
  const [data, setData] = useState<{
    actor: string;
    tickets: Ticket[];
    leads: Lead[];
    resolvedCount: number;
    resolvedThrough: string;
    messages: number;
    mode: string;
  }>();
  const [removal, setRemoval] = useState<
    Ticket | { count: number; through: string }
  >();
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [sessions, setSessions] = useState<
    { session_id: string; messages: number; latest: string }[]
  >([]);
  const [history, setHistory] = useState<{ role: string; content: string }[]>(
    [],
  );
  async function inspect(path: string) {
    try {
      const records = await adminRequest(
        "/api/admin/conversations" + path,
        token,
      );
      if (path) setHistory(records as typeof history);
      else setSessions(records as typeof sessions);
    } catch (e) {
      setNote(String(e));
    }
  }
  const [note, setNote] = useState("");
  const [form, setForm] = useState<"add" | "replace">();
  const [id, select] = useState<string>();
  const [job, setJob] = useState<string>();
  const [jobNote, setJobNote] = useState<string>();
  const doc = docs.find((x) => x.id === id);
  const refresh = useCallback(
    async (message: string) => {
      try {
        const list = await listKnowledgeDocuments(token);
        setDocs(list.documents);
        setData(
          (await adminRequest("/api/admin/dashboard", token)) as typeof data,
        );
        setNote(message);
      } catch (e) {
        setNote(String(e));
      }
    },
    [token],
  );
  useEffect(() => {
    void refresh("");
  }, [refresh]);
  async function reloadInbox() {
    try {
      setData(
        (await adminRequest("/api/admin/dashboard", token)) as typeof data,
      );
    } catch {
      setNote("Dashboard disconnected. Refresh to retry.");
    }
  }
  useSupportUpdates(!!data, reloadInbox);
  async function deleteResolved() {
    if (!removal || deleting) return;
    setDeleting(true);
    const target =
      "id" in removal
        ? removal.id
        : "resolved?through=" + encodeURIComponent(removal.through);
    try {
      const result = (await adminRequest(
        "/api/admin/tickets/" + target,
        token,
        {
          method: "DELETE",
        },
      )) as { deleted: number };
      setFeedback(
        `Deleted ${result.deleted} resolved ticket${result.deleted === 1 ? "" : "s"}.`,
      );
    } catch (error) {
      setFeedback(String(error));
    } finally {
      setRemoval(undefined);
      await refresh("");
      setDeleting(false);
    }
  }
  async function deleteLead(lead: Lead) {
    try {
      await adminRequest("/api/admin/leads/" + lead.id, token, {
        method: "DELETE",
      });
      setFeedback("Lead deleted.");
      await reloadInbox();
    } catch (error) {
      setFeedback(String(error));
    }
  }
  async function action(ticket: Ticket, verb: string, body?: string) {
    setFeedback("");
    try {
      await adminRequest(
        "/api/admin/tickets/" + ticket.id + "/" + verb,
        token,
        { method: "POST", body: JSON.stringify({ body }) },
      );
      await reloadInbox();
      return true;
    } catch (e) {
      setNote(String(e));
    }
  }
  return (
    <main>
      <header>
        <strong>KALSADA / Operations</strong>
        <button onClick={() => refresh("Updated")}>Refresh</button>
        <button onClick={logout}>Sign out</button>
      </header>
      <p role="status">{note}</p>
      {data && (
        <>
          <p>
            {data.mode} · {data.messages} chat messages · {data.tickets.length}{" "}
            recent tickets · {data.leads.length} lead{data.leads.length === 1 ? "" : "s"}
          </p>
          <div className="inbox-title">
            <h1>Support inbox</h1>
            <button
              className="ticket-delete"
              disabled={!data.resolvedCount || deleting}
              onClick={() =>
                setRemoval({
                  count: data.resolvedCount,
                  through: data.resolvedThrough,
                })
              }
            >
              Clear all resolved tickets ({data.resolvedCount})
            </button>
          </div>
          {feedback && <p role="status">{feedback}</p>}
          {removal && (
            <ConfirmDialog
              title={
                "id" in removal
                  ? "Delete resolved ticket?"
                  : "Clear all resolved tickets?"
              }
              description={
                ("id" in removal
                  ? `Permanently delete “${removal.subject}” and its replies?`
                  : `Permanently delete all ${removal.count} resolved tickets and their replies, including tickets outside this list?`) +
                " Chatbot history is kept. This cannot be undone."
              }
              destructive
              busy={deleting}
              confirmLabel={
                "id" in removal ? "Delete ticket" : "Clear all resolved tickets"
              }
              onCancel={() => setRemoval(undefined)}
              onConfirm={deleteResolved}
            />
          )}
          <SupportInbox
            tickets={data.tickets}
            actor={data.actor}
            action={action}
            remove={setRemoval}
          />
          <h2>Leads</h2>
          <LeadList leads={data.leads} remove={deleteLead} />
          <h2>Knowledge base</h2>
          <button
            onClick={() => {
              select(undefined);
              setForm("add");
            }}
          >
            + Add source
          </button>
          {docs.map((d) => (
            <article key={d.id}>
              <strong>{d.title}</strong> · {d.canonicalKey} ·{" "}
              {d.versionNumber ? "Active v" + d.versionNumber : d.status}
              <div>
                <button
                  onClick={() => {
                    select(d.id);
                    setJob(undefined);
                    setJobNote(undefined);
                  }}
                >
                  Versions
                </button>
                <button
                  onClick={() => {
                    select(d.id);
                    setForm("replace");
                  }}
                >
                  Update
                </button>
              </div>
            </article>
          ))}
          <details
            id="recent-chats"
            onToggle={(e) => {
              if (e.currentTarget.open) void inspect("");
            }}
          >
            <summary>Recent conversations</summary>
            {sessions.map((s) => (
              <button
                key={s.session_id}
                onClick={() => inspect("/" + s.session_id)}
              >
                {new Date(s.latest).toLocaleString()} · {s.messages} messages
              </button>
            ))}
            {history.map((m, i) => (
              <p key={i}>
                <strong>{m.role}</strong> {m.content}
              </p>
            ))}
          </details>
          {form ? (
            <SourceForm
              token={token}
              documents={docs}
              initialDocumentId={id}
              mode={form}
              onClose={() => {
                select(undefined);
                setForm(undefined);
              }}
              onComplete={(r, d) => {
                setForm(undefined);
                select(r.document?.id || d);
                setJob(r.jobId);
                setJobNote(r.message);
                void refresh(r.message || "Source saved");
              }}
            />
          ) : (
            doc && (
              <VersionDrawer
                token={token}
                document={doc}
                initialJobId={job}
                note={jobNote}
                onClose={() => select(undefined)}
                onChanged={refresh}
              />
            )
          )}
        </>
      )}
    </main>
  );
}
