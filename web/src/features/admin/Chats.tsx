import { useEffect, useState } from "react";
import { adminRequest } from "../../lib/adminApi";

type Chat = { session_id: string; messages: number; latest: string };
type Message = { role: string; content: string };

/** `messages` is the total message count. A change means there is something new to load. */
export default function Chats({
  token,
  messages,
}: {
  token: string;
  messages: number;
}) {
  const [chats, setChats] = useState<Chat[]>();
  const [selected, setSelected] = useState("");
  const [history, setHistory] = useState<Message[]>([]);
  const [error, setError] = useState("");
  const id = selected || chats?.[0]?.session_id;

  useEffect(() => {
    let stale = false;
    adminRequest("/api/admin/conversations", token)
      .then((list) => {
        if (stale) return;
        setChats(list as Chat[]);
        setError("");
      })
      .catch((e: Error) => !stale && setError(e.message));
    return () => {
      stale = true;
    };
  }, [token, messages]);
  useEffect(() => {
    if (!id) return;
    let stale = false;
    adminRequest("/api/admin/conversations/" + id, token)
      .then((list) => !stale && setHistory(list as Message[]))
      .catch((e: Error) => !stale && setError(e.message));
    return () => {
      stale = true;
    };
  }, [token, messages, id]);

  if (error)
    return (
      <p className="admin-error" role="alert">
        {error}
      </p>
    );
  if (!chats) return <p className="admin-intro">Loading…</p>;
  if (!chats.length)
    return <p className="empty-inbox">No conversations yet.</p>;
  return (
    <div className="support-inbox">
      <nav aria-label="Chatbot conversations" className="inbox-list">
        {chats.map((c) => (
          <button
            key={c.session_id}
            type="button"
            aria-pressed={c.session_id === id}
            onClick={() => {
              setHistory([]);
              setSelected(c.session_id);
            }}
          >
            <b>Visitor #{c.session_id.slice(0, 6).toUpperCase()}</b>
            <span className="inbox-preview">
              {new Date(c.latest).toLocaleString()} · {c.messages} messages
            </span>
          </button>
        ))}
      </nav>
      <div className="inbox-log" role="log" aria-label="Chat messages">
        {history.map((m, i) => (
          <div
            key={i}
            className={"inbox-message" + (m.role === "user" ? "" : " agent")}
          >
            <b>{m.role === "user" ? "Visitor" : "Chatbot"}</b>
            {m.content}
          </div>
        ))}
      </div>
    </div>
  );
}
