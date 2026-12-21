import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { Check, Inbox, Send, Trash2, Undo2 } from "lucide-react";

export type Ticket = {
  id: string;
  subject: string;
  issue: string;
  status: "open" | "assigned" | "resolved";
  assigned_to: string | null;
  username?: string;
  activity?: string;
  transcript?: { role: string; content: string }[];
  replies: string[];
};

type Props = {
  tickets: Ticket[];
  actor: string;
  action: (
    ticket: Ticket,
    verb: string,
    body: string,
  ) => Promise<boolean | undefined>;
  remove: (ticket: Ticket) => void;
  selected: string;
  setSelected: (id: string) => void;
  drafts: Record<string, string>;
  setDrafts: Dispatch<SetStateAction<Record<string, string>>>;
};

function customer(t: Ticket) {
  return t.username || "Customer #" + t.id.slice(0, 6).toUpperCase();
}

function label(t: Ticket, actor: string) {
  if (t.status === "resolved") return "Resolved";
  if (t.status === "open") return "Waiting";
  return t.assigned_to === actor ? "Yours" : "Assigned";
}

export default function SupportInbox({
  tickets,
  actor,
  action,
  remove,
  selected,
  setSelected,
  drafts,
  setDrafts,
}: Props) {
  const [busy, setBusy] = useState(false);
  const thread = useRef<HTMLDivElement>(null);
  const selectedRow = useRef<HTMLButtonElement>(null);
  const ticket = tickets.find((t) => t.id === selected) ?? tickets[0];
  const id = ticket?.id;
  const draft = drafts[id] ?? "";
  const count = ticket?.replies.length;
  const position = tickets.indexOf(ticket);

  useEffect(() => {
    if (id) setSelected(id);
  }, [id, setSelected]);
  useEffect(() => {
    const row = selectedRow.current;
    const list = row?.parentElement;
    if (!row || !list) return;
    const item = row.getBoundingClientRect();
    const panel = list.getBoundingClientRect();
    if (item.left < panel.left || item.right > panel.right)
      list.scrollLeft += item.left - panel.left - 8;
    if (item.top < panel.top || item.bottom > panel.bottom)
      list.scrollTop += item.top - panel.top - 8;
  }, [id, position]);
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [id, count]);

  if (!ticket)
    return (
      <p className="empty-inbox">
        <Inbox aria-hidden="true" /> No one is waiting for a person.
      </p>
    );

  const resolved = ticket.status === "resolved";
  const mine = !ticket.assigned_to || ticket.assigned_to === actor;
  async function submit(verb: string, value: string) {
    if (busy || !value.trim()) return;
    setBusy(true);
    try {
      const ok = await action(ticket, verb, value.trim());
      if (ok && verb === "reply") setDrafts((prev) => ({ ...prev, [id]: "" }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="support-inbox">
      <nav aria-label="Support conversations" className="inbox-list">
        {tickets.map((t) => (
          <button
            key={t.id}
            ref={id === t.id ? selectedRow : undefined}
            type="button"
            aria-pressed={id === t.id}
            onClick={() => setSelected(t.id)}
          >
            <span className="inbox-row">
              <b>{customer(t)}</b>
              <span className={"inbox-state " + t.status}>
                {label(t, actor)}
              </span>
            </span>
            <span className="inbox-subject">{t.subject}</span>
            <span className="inbox-preview">
              {t.replies
                .at(-1)
                ?.replace(/^agent: /, "Support: ")
                .replace(/^user: /, "Customer: ") || "New request"}
            </span>
          </button>
        ))}
      </nav>
      <div className="inbox-chat">
        <div className="inbox-head">
          <div>
            <strong>{customer(ticket)}</strong>
            <div className="inbox-meta">
              {label(ticket, actor)}
              {ticket.activity &&
                " · " + new Date(ticket.activity).toLocaleString()}
            </div>
          </div>
          <div className="admin-actions">
            {mine && (
              <button
                disabled={busy}
                onClick={() => submit("status", resolved ? "open" : "resolved")}
              >
                {resolved ? (
                  <>
                    <Undo2 size={15} />
                    Reopen
                  </>
                ) : (
                  <>
                    <Check size={15} />
                    Resolve
                  </>
                )}
              </button>
            )}
            {resolved && (
              <button
                className="admin-danger"
                disabled={busy}
                onClick={() => remove(ticket)}
              >
                <Trash2 size={15} />
                Delete ticket
              </button>
            )}
          </div>
        </div>
        <div
          key={id}
          ref={thread}
          className="inbox-log"
          role="log"
          aria-label="Support messages"
        >
          {!!ticket.transcript?.length && (
            <details>
              <summary>View shared chatbot history</summary>
              {ticket.transcript.map((m, i) => (
                <p key={i}>
                  <b>{m.role === "user" ? "Customer" : "Chatbot"}</b>{" "}
                  {m.content}
                </p>
              ))}
            </details>
          )}
          <div className="inbox-message">
            <b>Customer</b>
            {ticket.issue}
          </div>
          {ticket.replies.map((line, i) => {
            const agent = line.startsWith("agent: ");
            return (
              <div
                key={i}
                className={"inbox-message" + (agent ? " agent" : "")}
              >
                <b>{agent ? "Support" : "Customer"}</b>
                {line.replace(/^(agent|user): /, "")}
              </div>
            );
          })}
        </div>
        {resolved || !mine ? (
          <div className="inbox-notice">
            {resolved
              ? "This conversation is resolved."
              : "Another agent is handling this conversation."}
          </div>
        ) : (
          <form
            className="inbox-compose"
            onSubmit={(e) => {
              e.preventDefault();
              void submit("reply", draft);
            }}
          >
            <textarea
              aria-label="Reply to customer"
              placeholder="Write a reply…"
              rows={2}
              maxLength={2000}
              value={draft}
              readOnly={busy}
              onChange={(e) => setDrafts({ ...drafts, [id]: e.target.value })}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button className="admin-primary" disabled={busy || !draft.trim()}>
              <Send size={16} />
              Send
            </button>
            {ticket.status === "open" && (
              <small>Your first reply assigns this ticket to you.</small>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
