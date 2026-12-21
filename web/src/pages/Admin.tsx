import { supabase, useSupportUpdates } from "../lib/support";
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { Plus } from "lucide-react";
import { Brand } from "../components/Layout";
import AdminLogin from "../features/admin/AdminLogin";
import Chats from "../features/admin/Chats";
import ConfirmDialog from "../features/admin/ConfirmDialog";
import KnowledgeList from "../features/admin/KnowledgeList";
import LeadList, { type Lead } from "../features/admin/LeadList";
import SourceForm from "../features/admin/SourceForm";
import SupportInbox, { type Ticket } from "../features/admin/SupportInbox";
import VersionDrawer from "../features/admin/VersionDrawer";
import { adminRequest, listKnowledgeDocuments } from "../lib/adminApi";
import type { KnowledgeDocument } from "../types/knowledge";
import "./admin.css";

const OFFLINE = "Dashboard disconnected. Press Refresh to retry.";
const PAGES = [
  { id: "inbox", name: "Inbox" },
  { id: "leads", name: "Leads" },
  { id: "knowledge", name: "Knowledge" },
  { id: "chats", name: "Chats" },
];

function reason(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export default function Admin() {
  const [token, login] = useState("");
  const [email, setEmail] = useState("");
  useEffect(() => {
    const sub = supabase?.auth.onAuthStateChange((_, session) => {
      login(session?.access_token || "");
      setEmail(session?.user.email || "");
    });
    return () => sub?.data.subscription.unsubscribe();
  }, []);
  return (
    <div className="operations">
      {token ? (
        <Workspace
          token={token}
          email={email}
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

function Page({
  title,
  intro,
  actions,
  children,
}: {
  title: string;
  intro: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <header className="admin-page-head">
        <h1>{title}</h1>
        {actions}
      </header>
      <p className="admin-intro">{intro}</p>
      {children}
    </>
  );
}

function Workspace({
  token,
  email,
  logout,
}: {
  token: string;
  email: string;
  logout: () => void;
}) {
  const { hash } = useLocation();
  const page = PAGES.find((p) => "#" + p.id === hash)?.id ?? "inbox";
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
  const [note, setNote] = useState("");
  // Kept here so an unfinished reply survives a visit to another page.
  const [selected, setSelected] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [form, setForm] = useState<"add" | "replace">();
  const [id, select] = useState<string>();
  const [job, setJob] = useState<string>();
  const [jobNote, setJobNote] = useState<string>();
  const doc = docs.find((x) => x.id === id);
  const waiting = data?.tickets.filter((t) => t.status === "open").length;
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
        setNote(reason(e));
      }
    },
    [token],
  );
  useEffect(() => {
    void refresh("");
  }, [refresh]);
  useEffect(() => setNote(""), [page]);
  async function reloadInbox() {
    try {
      setData(
        (await adminRequest("/api/admin/dashboard", token)) as typeof data,
      );
      setNote((current) => (current === OFFLINE ? "" : current));
    } catch {
      setNote(OFFLINE);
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
    let message;
    try {
      const result = (await adminRequest(
        "/api/admin/tickets/" + target,
        token,
        {
          method: "DELETE",
        },
      )) as { deleted: number };
      message = `Deleted ${result.deleted} resolved ticket${result.deleted === 1 ? "" : "s"}.`;
    } catch (error) {
      message = reason(error);
    }
    setRemoval(undefined);
    await refresh(message);
    setDeleting(false);
  }
  async function deleteLead(lead: Lead) {
    try {
      await adminRequest("/api/admin/leads/" + lead.id, token, {
        method: "DELETE",
      });
      setNote("Lead deleted.");
      await reloadInbox();
    } catch (error) {
      setNote(reason(error));
    }
  }
  async function action(ticket: Ticket, verb: string, body?: string) {
    setNote("");
    try {
      await adminRequest(
        "/api/admin/tickets/" + ticket.id + "/" + verb,
        token,
        { method: "POST", body: JSON.stringify({ body }) },
      );
      await reloadInbox();
      return true;
    } catch (e) {
      setNote(reason(e));
    }
  }
  return (
    <div className="admin-shell">
      <aside className="admin-side">
        <Brand />
        <nav aria-label="Dashboard">
          {PAGES.map((p) => (
            <Link
              key={p.id}
              to={"#" + p.id}
              aria-current={p.id === page ? "page" : undefined}
            >
              {p.name}
              {p.id === "inbox" && !!waiting && (
                <span className="admin-count">
                  {waiting}
                  <span className="admin-hidden"> waiting</span>
                </span>
              )}
            </Link>
          ))}
        </nav>
        <div className="admin-account">
          {data && data.mode !== "rag" && (
            <span className="admin-pill">Demo data</span>
          )}
          {email && <span className="admin-email">{email}</span>}
          <button className="admin-link" onClick={() => refresh("Updated.")}>
            Refresh
          </button>
          <button className="admin-link" onClick={logout}>
            Sign out
          </button>
        </div>
      </aside>
      <main>
        <p role="status" className="admin-note">
          {note}
        </p>
        {!data ? (
          !note && <p className="admin-intro">Loading…</p>
        ) : page === "inbox" ? (
          <Page
            title="Inbox"
            intro="Players who need a person land here. Your replies show up in their chat."
            actions={
              data.resolvedCount > 0 && (
                <button
                  className="admin-danger"
                  disabled={deleting}
                  onClick={() =>
                    setRemoval({
                      count: data.resolvedCount,
                      through: data.resolvedThrough,
                    })
                  }
                >
                  Clear resolved ({data.resolvedCount})
                </button>
              )
            }
          >
            <SupportInbox
              tickets={data.tickets}
              actor={data.actor}
              action={action}
              remove={setRemoval}
              selected={selected}
              setSelected={setSelected}
              drafts={drafts}
              setDrafts={setDrafts}
            />
          </Page>
        ) : page === "leads" ? (
          <Page
            title="Leads"
            intro="Visitors who left their email in the chat and agreed to be contacted."
          >
            <LeadList leads={data.leads} remove={deleteLead} />
          </Page>
        ) : page === "knowledge" ? (
          <Page
            title="Knowledge"
            intro="The chatbot answers only from live sources. Add a file or website, then activate it."
            actions={
              <button
                className="admin-primary"
                onClick={() => {
                  select(undefined);
                  setForm("add");
                }}
              >
                <Plus size={17} aria-hidden="true" />
                Add source
              </button>
            }
          >
            <KnowledgeList
              docs={docs}
              openVersions={(d) => {
                select(d.id);
                setJob(undefined);
                setJobNote(undefined);
              }}
              update={(d) => {
                select(d.id);
                setForm("replace");
              }}
            />
          </Page>
        ) : (
          <Page
            title="Chats"
            intro="The latest 100 conversations with the chatbot, newest first."
          >
            <Chats token={token} messages={data.messages} />
          </Page>
        )}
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
                : `Permanently delete ${removal.count} resolved ticket${removal.count === 1 ? "" : "s"} with all replies, including any outside this list?`) +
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
              void refresh(r.message || "Source saved.");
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
      </main>
    </div>
  );
}
