import { useSupportUpdates } from "../lib/support";
import { followUp } from "../lib/api";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  X,
  Minus,
  Send,
  RotateCcw,
  ChevronDown,
  UserRound,
  Bot,
  ExternalLink,
  LoaderCircle,
  ShieldCheck,
  Mail,
} from "lucide-react";
import LeadForm from "./LeadForm";
import { useChat } from "../features/chat/ChatContext";
import {
  createTicket,
  getTicketReplies,
  sendChatMessage,
  SupportApiError,
} from "../lib/api";
import type { HumanReply } from "../lib/api";
import type { ChatMessage } from "../types/chat";

const welcomeMessage: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "Kumusta! Ask me about gangs, hideouts, currencies, or the game. If your concern needs a person, you can request human support here.",
};
const suggestions = [
  "How many gangs are there?",
  "What is the Tier 3 capacity?",
  "Are cash and summon tickets the same?",
];

function errorHeading(error: SupportApiError) {
  if (error.offline)
    return "Support service offline · your message has not been sent";
  if (error.status === 429) return "Too many requests — try again shortly";
  if (error.code) return `Support request failed · ${error.code}`;
  return `Support request failed${error.status ? ` (${error.status})` : ""}`;
}

function Mascot() {
  return (
    <svg viewBox="0 0 116 126" aria-hidden="true">
      <ellipse cx="57" cy="118" rx="38" ry="6" fill="#000" opacity=".28" />
      <path
        d="M39 88l-4 25h16l6-25M70 88l4 25H58l-5-25"
        fill="#25282b"
        stroke="#17130d"
        strokeWidth="2"
      />
      <path
        d="M29 112h24v8H26c-4-2-2-6 3-8zM58 112h20c7 2 8 6 4 8H58z"
        fill="#eee7d8"
        stroke="#17130d"
        strokeWidth="2"
      />
      <path
        d="M27 57c7-11 50-13 59 0l-8 39H35z"
        fill="#d5a23d"
        stroke="#17130d"
        strokeWidth="2.5"
      />
      <path d="M51 55h14l5 39H47z" fill="#f1e9da" />
      <path
        d="M47 56l9 11-11 9M69 55l-8 12 12 8"
        fill="none"
        stroke="#17130d"
        strokeWidth="2"
      />
      <path
        d="M30 61L15 48 8 55l20 26M84 61l14-19 8 5-16 31"
        fill="#d5a23d"
        stroke="#17130d"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M8 55c-5-2-7-9-4-10 2-1 4 3 5 4-1-7 1-11 4-10 3 1 2 8 3 11"
        fill="#b97852"
        stroke="#17130d"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M98 43c1-7 3-12 6-10 2 1 0 5 0 7 5-4 8-3 8 0 0 4-6 8-10 9"
        fill="#b97852"
        stroke="#17130d"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M36 23c0-17 41-19 44 0l-3 22c-4 15-32 16-38 1z"
        fill="#c98c62"
        stroke="#17130d"
        strokeWidth="2.5"
      />
      <path
        d="M33 30c-7-18 5-29 24-28 20 0 28 11 23 30l-8-12-4 7-5-12c-8 9-18 11-30 10z"
        fill="#1a1b1c"
        stroke="#17130d"
        strokeWidth="2"
      />
      <path
        d="M37 13C43-2 70-3 78 11L61 13z"
        fill="#d5a23d"
        stroke="#17130d"
        strokeWidth="2.5"
      />
      <path
        d="M62 12l23 5c4 2 2 6-2 6l-23-5"
        fill="#b98229"
        stroke="#17130d"
        strokeWidth="2"
      />
      <path
        d="M43 36h8M63 36h8"
        stroke="#17130d"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M51 46c5 4 10 4 14-1"
        fill="none"
        stroke="#17130d"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M30 69l-5 13M84 68l4 12" stroke="#f0c360" strokeWidth="3" />
      <circle cx="76" cy="80" r="3" fill="#17130d" />
    </svg>
  );
}

export default function ChatWidget() {
  const { isOpen, openChat, closeChat } = useChat();
  const [minimized, setMinimized] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage]);
  const [sessionId, setSessionId] = useState<string | undefined>(() => {
    try {
      return sessionStorage.getItem("kalsada.session") || undefined;
    } catch {
      return undefined;
    }
  });
  const [sessionToken, setSessionToken] = useState<string | undefined>(() => {
    try {
      return sessionStorage.getItem("kalsada.sessionToken") || undefined;
    } catch {
      return undefined;
    }
  });
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<SupportApiError | null>(null);
  const [failedQuestion, setFailedQuestion] = useState("");
  const [showEscalation, setShowEscalation] = useState(false);
  const [showLead, setShowLead] = useState(false);
  const [leadNote, setLeadNote] = useState("");
  const [issue, setIssue] = useState("");
  const [consent, setConsent] = useState(false);
  const [ticketPending, setTicketPending] = useState(false);
  const [ticketStatus, setTicketStatus] = useState("");
  const [ticketId, setTicketId] = useState(() => {
    try {
      return sessionStorage.getItem("kalsada.ticket") || "";
    } catch {
      return "";
    }
  });
  const [ticketOpen, setTicketOpen] = useState(Boolean(ticketId));
  const [inSupport, setInSupport] = useState(() => {
    try {
      return !!ticketId && sessionStorage.getItem("kalsada.pausedTicket") !== ticketId;
    } catch {
      return !!ticketId;
    }
  });
  function switchChannel() {
    if (!ticketOpen) {
      setShowEscalation(true);
      return;
    }
    try {
      if (inSupport) sessionStorage.setItem("kalsada.pausedTicket", ticketId);
      else sessionStorage.removeItem("kalsada.pausedTicket");
    } catch {}
    setInSupport(!inSupport);
    inputRef.current?.focus();
  }
  function track(id: string) {
    setTicketId(id);
    setTicketOpen(true);
    setInSupport(true);
    setReplies([]);
    setTicketStatus(
      "Sent to the support queue. You can message the team here.",
    );
    try {
      sessionStorage.setItem("kalsada.ticket", id);
      sessionStorage.removeItem("kalsada.pausedTicket");
    } catch {}
  }
  const [replies, setReplies] = useState<HumanReply[]>([]);
  const [repliesLoading, setRepliesLoading] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen && !minimized)
      window.setTimeout(() => inputRef.current?.focus(), 50);
  }, [isOpen, minimized]);

  useEffect(() => {
    if (isOpen)
      logRef.current?.scrollTo({
        top: logRef.current.scrollHeight,
        behavior: "smooth",
      });
  }, [messages, pending, error, ticketStatus, replies, isOpen, inSupport, leadNote]);

  const handleClose = () => {
    closeChat();
    setMinimized(false);
    window.setTimeout(() => launcherRef.current?.focus(), 20);
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleGlobalKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeChat();
      setMinimized(false);
      window.setTimeout(() => launcherRef.current?.focus(), 20);
    };
    document.addEventListener("keydown", handleGlobalKey);
    return () => document.removeEventListener("keydown", handleGlobalKey);
  }, [isOpen, closeChat]);

  useSupportUpdates(isOpen && !!ticketId, () => void loadReplies());
  useEffect(() => {
    if (isOpen && ticketId) void loadReplies();
  }, [ticketId, isOpen]);
  function rememberSession(next: { sessionId?: string; sessionToken?: string }) {
    if (next.sessionId) setSessionId(next.sessionId);
    if (next.sessionToken) setSessionToken(next.sessionToken);
    try {
      if (next.sessionId)
        sessionStorage.setItem("kalsada.session", next.sessionId);
      if (next.sessionToken)
        sessionStorage.setItem("kalsada.sessionToken", next.sessionToken);
    } catch {
      /* Continue without persistence. */
    }
  }
  const send = async (question: string, retry = false) => {
    const clean = question.trim();
    if (!clean || pending) return;
    if (inSupport && ticketId && sessionId && sessionToken) {
      setPending(true);
      try {
        await followUp(ticketId, { sessionId, sessionToken }, clean);
        setInput("");
        await loadReplies();
      } catch {
        setTicketStatus(
          "Message not sent. Check the ticket status and try again.",
        );
      } finally {
        setPending(false);
      }
      return;
    }
    if (!retry)
      setMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: "user", content: clean },
      ]);
    setInput("");
    setLeadNote("");
    setPending(true);
    setError(null);
    setFailedQuestion(clean);
    try {
      const result = await sendChatMessage(
        clean,
        sessionId && sessionToken ? { sessionId, sessionToken } : undefined,
      );
      rememberSession(result);
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: result.answer,
          mode: result.mode,
          status: result.status,
          errorCode: result.errorCode,
          sources: result.sources,
          needsHuman: result.needsHuman,
        },
      ]);
      setFailedQuestion("");
      const sid = result.sessionId || sessionId,
        token = result.sessionToken || sessionToken;
      if (result.needsHuman && sid && token) {
        if (ticketOpen && ticketId) {
          // Reuse the visitor's current ticket and forward only this question.
          switchChannel();
          try {
            await followUp(ticketId, { sessionId: sid, sessionToken: token }, clean);
            await loadReplies();
          } catch {
            setInput(clean);
            setTicketStatus("Your question wasn't sent. Check the ticket and try again.");
          }
          return;
        }
        try {
          track(
            (
              await createTicket(
                { sessionId: sid, sessionToken: token },
                clean,
                false,
              )
            ).id,
          );
        } catch {
          setTicketStatus(
            "Automatic handoff failed. Choose Human support to retry.",
          );
        }
      }
    } catch (caught) {
      setError(
        caught instanceof SupportApiError
          ? caught
          : new SupportApiError(
              "Support service offline. Your message has not been sent.",
              { offline: true },
            ),
      );
    } finally {
      setPending(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(input);
  };
  const handleInputKey = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void send(input);
    }
  };

  const escalate = async (event: FormEvent) => {
    event.preventDefault();
    if (!issue.trim() || ticketPending) return;
    if (!sessionId || !sessionToken) {
      setTicketStatus(
        "Send a chat message first to start a secure support session. No ticket was created.",
      );
      return;
    }
    setTicketPending(true);
    setTicketStatus("");
    try {
      const result = await createTicket(
        { sessionId, sessionToken },
        issue.trim(),
        consent,
      );
      track(result.id);
      setIssue("");
      setShowEscalation(false);
    } catch (caught) {
      setTicketStatus(
        caught instanceof Error
          ? caught.message
          : "Support service offline. Your request was not sent.",
      );
    } finally {
      setTicketPending(false);
    }
  };

  const loadReplies = async () => {
    if (!ticketId || repliesLoading || !sessionId || !sessionToken) return;
    setRepliesLoading(true);
    try {
      const result = await getTicketReplies(ticketId, {
        sessionId,
        sessionToken,
      });
      setReplies((prev) =>
        prev.length === result.replies.length &&
        prev.at(-1)?.id === result.replies.at(-1)?.id
          ? prev
          : result.replies,
      );
      setTicketStatus(
        result.status === "resolved"
          ? "Resolved. New questions go to the chatbot."
          : result.status === "assigned"
            ? "An agent has taken your request."
            : "In the support queue. You can send more details here.",
      );
      setTicketOpen(result.status !== "resolved");
      if (result.status === "resolved") {
        setInSupport(false);
        try {
          sessionStorage.removeItem("kalsada.ticket");
          sessionStorage.removeItem("kalsada.pausedTicket");
        } catch {}
      }
    } catch (caught) {
      if (caught instanceof SupportApiError && caught.status === 404) {
        setTicketOpen(false);
        setInSupport(false);
        setTicketId("");
        setReplies([]);
        setTicketStatus("This ticket is no longer available. New questions go to the chatbot.");
        try {
          sessionStorage.removeItem("kalsada.ticket");
          sessionStorage.removeItem("kalsada.pausedTicket");
        } catch {}
        return;
      }
      setTicketStatus(
        caught instanceof Error
          ? caught.message
          : "Could not check for replies.",
      );
    } finally {
      setRepliesLoading(false);
    }
  };

  return (
    <>
      {!isOpen && (
        <div className="chat-launcher-wrap">
          <span className="chat-launcher-label">Need a hand?</span>
          <button
            ref={launcherRef}
            className="chat-launcher"
            onClick={openChat}
            aria-label="Open Kalsada support chat"
          >
            <Mascot />
            <span className="chat-launcher__status" />
          </button>
        </div>
      )}
      {isOpen && (
        <section
          className={`chat-widget${minimized ? " is-minimized" : ""}`}
          role="dialog"
          aria-modal="false"
          aria-labelledby="chat-title"
        >
          <header className="chat-header">
            <div className="chat-header__avatar">
              <Mascot />
            </div>
            <button
              className="chat-header__title"
              onClick={() => setMinimized(false)}
              aria-label={minimized ? "Restore support chat" : undefined}
            >
              <strong id="chat-title">Kalsada Support</strong>
              <span>
                <i />
                Game info & player help
              </span>
            </button>
            <div className="chat-header__actions">
              <button
                onClick={() => setMinimized((value) => !value)}
                aria-label={minimized ? "Restore chat" : "Minimize chat"}
              >
                <Minus aria-hidden="true" />
              </button>
              <button onClick={handleClose} aria-label="Close chat">
                <X aria-hidden="true" />
              </button>
            </div>
          </header>
          {!minimized && (
            <>
              <div
                className="chat-log"
                ref={logRef}
                aria-live="polite"
                aria-busy={pending}
              >
                <div className="chat-day">Support conversation</div>
                {messages.map((message) => (
                  <div
                    className={`chat-message chat-message--${message.role}`}
                    key={message.id}
                  >
                    <div className="chat-bubble">
                      {message.mode === "demo" && (
                        <span className="demo-label">
                          Demo answer · not live AI
                        </span>
                      )}
                      {message.status === "unavailable" && (
                        <span className="demo-label chat-unavailable-label">
                          Live RAG unavailable · saved system response
                          {message.errorCode ? ` · ${message.errorCode}` : ""}
                        </span>
                      )}
                      <p>{message.content}</p>
                      {message.sources && message.sources.length > 0 && (
                        <details className="chat-sources">
                          <summary>
                            Sources ({message.sources.length})
                            <ChevronDown size={14} aria-hidden="true" />
                          </summary>
                          <ol>
                            {message.sources.map((source, index) => (
                              <li key={`${source.id || source.title}-${index}`}>
                                {source.url &&
                                /^https?:\/\//.test(source.url) ? (
                                  <a
                                    href={source.url}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    {source.title}
                                    <ExternalLink
                                      size={12}
                                      aria-hidden="true"
                                    />
                                  </a>
                                ) : (
                                  <strong>{source.title}</strong>
                                )}
                                {(source.page || source.section) && (
                                  <span>
                                    {source.page
                                      ? `Page ${source.page}`
                                      : source.section}
                                    {source.version
                                      ? ` · v${source.version}`
                                      : ""}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ol>
                        </details>
                      )}
                    </div>
                    {message.needsHuman && !ticketOpen && (
                      <button
                        className="chat-inline-escalate"
                        onClick={() => setShowEscalation(true)}
                      >
                        Request human support
                      </button>
                    )}
                  </div>
                ))}
                {pending && (
                  <div className="chat-message chat-message--assistant">
                    <div
                      className="chat-bubble typing"
                      aria-label="Support is responding"
                    >
                      <i />
                      <i />
                      <i />
                    </div>
                  </div>
                )}
                {error && (
                  <div className="chat-error" role="alert">
                    <strong>{errorHeading(error)}</strong>
                    <p>{error.message}</p>
                    {error.retryAfter && (
                      <small>Retry-After: {error.retryAfter}</small>
                    )}
                    <button
                      onClick={() => void send(failedQuestion, true)}
                      disabled={pending}
                    >
                      <RotateCcw size={15} aria-hidden="true" />
                      Retry message
                    </button>
                  </div>
                )}
                {ticketStatus && (inSupport || !ticketOpen) && (
                  <div className="ticket-status" role="status">
                    <ShieldCheck size={18} aria-hidden="true" />
                    <p>{ticketStatus}</p>
                    {ticketId && (
                      <button
                        onClick={() => void loadReplies()}
                        disabled={repliesLoading}
                      >
                        {repliesLoading
                          ? "Checking…"
                          : "Check for human replies"}
                      </button>
                    )}
                  </div>
                )}
                {(inSupport || !ticketOpen) && replies.map((reply) => (
                  <div className="human-reply" key={reply.id}>
                    <span>{reply.author}</span>
                    <p>{reply.content}</p>
                  </div>
                ))}
                {leadNote && (
                  <div className="ticket-status" role="status">
                    <Mail size={18} aria-hidden="true" />
                    <p>{leadNote}</p>
                  </div>
                )}
                {messages.length === 1 && !inSupport && (
                  <div className="chat-suggestions">
                    <span>Try asking</span>
                    {suggestions.map((suggestion) => (
                      <button
                        key={suggestion}
                        onClick={() => void send(suggestion)}
                        disabled={pending}
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {showLead ? (
                <LeadForm
                  credentials={
                    sessionId && sessionToken
                      ? { sessionId, sessionToken }
                      : undefined
                  }
                  onSession={rememberSession}
                  onDone={(message) => {
                    setLeadNote(message);
                    setShowLead(false);
                  }}
                  onClose={() => setShowLead(false)}
                />
              ) : showEscalation ? (
                <form className="escalation-form" onSubmit={escalate}>
                  <div>
                    <strong>Request human support</strong>
                    <button
                      type="button"
                      onClick={() => setShowEscalation(false)}
                      aria-label="Cancel escalation"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                  <label htmlFor="support-issue">
                    What do you need help with?
                  </label>
                  <textarea
                    id="support-issue"
                    value={issue}
                    onChange={(event) => setIssue(event.target.value)}
                    maxLength={1500}
                    required
                    placeholder="Describe your account, bug, payment, or other concern."
                  />
                  <label className="consent-row">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(event) => setConsent(event.target.checked)}
                    />
                    <span>Include this chat transcript with my request.</span>
                  </label>
                  <button
                    className="button button--gold"
                    disabled={!issue.trim() || ticketPending}
                  >
                    {ticketPending ? (
                      <LoaderCircle
                        className="spin"
                        size={17}
                        aria-hidden="true"
                      />
                    ) : (
                      <UserRound size={17} aria-hidden="true" />
                    )}
                    Create support request
                  </button>
                  <small>
                    Do not include passwords or payment details. Your request
                    will appear in the support inbox.
                  </small>
                </form>
              ) : (
                <form className="chat-composer" onSubmit={submit}>
                  <button
                    type="button"
                    className="escalate-button"
                    disabled={pending}
                    onClick={switchChannel}
                  >
                    {inSupport ? <Bot size={16} aria-hidden="true" /> : <UserRound size={16} aria-hidden="true" />}
                    {inSupport ? "Back to chatbot" : ticketOpen ? "Resume human support" : "Human support"}
                  </button>
                  <button
                    type="button"
                    className="escalate-button"
                    disabled={pending}
                    onClick={() => setShowLead(true)}
                  >
                    <Mail size={16} aria-hidden="true" />
                    Get updates
                  </button>
                  <div className="chat-input-row">
                    <textarea
                      ref={inputRef}
                      value={input}
                      onChange={(event) => setInput(event.target.value)}
                      onKeyDown={handleInputKey}
                      maxLength={2000}
                      rows={1}
                      placeholder={
                        inSupport
                          ? "Message human support…"
                          : "Ask about Kalsada…"
                      }
                      aria-label="Message Kalsada support"
                      disabled={pending}
                    />
                    <button
                      className="send-button"
                      type="submit"
                      disabled={!input.trim() || pending}
                      aria-label="Send message"
                    >
                      {pending ? (
                        <LoaderCircle className="spin" aria-hidden="true" />
                      ) : (
                        <Send aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <p>
                    {inSupport
                      ? "Messaging human support"
                      : ticketOpen ? "Chatbot mode. Your support ticket is still open." : "Unanswered questions go to human support."}{" "}
                    Never share passwords.
                  </p>
                </form>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
