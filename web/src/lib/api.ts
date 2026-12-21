import type { ChatApiResponse, ChatSource, TicketResult } from "../types/chat";

const API_ORIGIN = (
  import.meta.env.VITE_API_ORIGIN || "http://localhost:8787"
).replace(/\/$/, "");

export class SupportApiError extends Error {
  offline: boolean;
  status?: number;
  code?: string;
  retryAfter?: string;
  constructor(
    message: string,
    options: {
      offline?: boolean;
      status?: number;
      code?: string;
      retryAfter?: string;
    } = {},
  ) {
    super(message);
    this.name = "SupportApiError";
    this.offline = options.offline ?? false;
    this.status = options.status;
    this.code = options.code;
    this.retryAfter = options.retryAfter;
  }
}

async function request(path: string, init?: RequestInit): Promise<unknown> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${API_ORIGIN}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
    const data = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (!response.ok) {
      const errorObject =
        typeof data.error === "object" && data.error
          ? (data.error as Record<string, unknown>)
          : undefined;
      const code =
        typeof errorObject?.code === "string"
          ? errorObject.code
          : typeof data.code === "string"
            ? data.code
            : undefined;
      const detail =
        typeof data.error === "string"
          ? data.error
          : typeof errorObject?.message === "string"
            ? errorObject.message
            : typeof data.message === "string"
              ? data.message
              : "";
      const persistedRagStatus =
        response.status === 503 &&
        (code === "RAG_PROVIDERS_UNAVAILABLE" ||
          code === "RAG_NOT_IMPLEMENTED") &&
        typeof data.answer === "string";
      if (persistedRagStatus) return data;
      throw new SupportApiError(
        detail || `Support request failed (${response.status}).`,
        {
          status: response.status,
          code,
          retryAfter: response.headers.get("Retry-After") || undefined,
        },
      );
    }
    return data;
  } catch (error) {
    if (error instanceof SupportApiError) throw error;
    throw new SupportApiError(
      "Support service offline. Your message has not been sent.",
      { offline: true },
    );
  } finally {
    window.clearTimeout(timeout);
  }
}

function readSessionId(data: ChatApiResponse): string | undefined {
  return data.sessionId || data.session?.id;
}

export interface SessionCredentials {
  sessionId: string;
  sessionToken: string;
}

export async function sendChatMessage(
  question: string,
  credentials?: SessionCredentials,
) {
  const data = (await request("/api/chat", {
    method: "POST",
    body: JSON.stringify({ message: question, ...credentials }),
  })) as ChatApiResponse;
  const nestedMessage =
    typeof data.message === "object" ? data.message : undefined;
  const answer =
    data.answer ||
    data.reply ||
    (typeof data.message === "string"
      ? data.message
      : nestedMessage?.content || nestedMessage?.answer);
  if (!answer)
    throw new SupportApiError(
      "The support response did not include an answer.",
      { code: "INVALID_RESPONSE" },
    );
  const sources = data.sources || data.citations || [];
  const errorObject =
    typeof data.error === "object" && data.error
      ? (data.error as Record<string, unknown>)
      : undefined;
  return {
    answer,
    sessionId: readSessionId(data),
    sessionToken: data.sessionToken,
    mode: data.mode,
    status: data.status,
    errorCode:
      typeof errorObject?.code === "string" ? errorObject.code : undefined,
    sources: sources.filter((source): source is ChatSource =>
      Boolean(source && typeof source.title === "string"),
    ),
    needsHuman: Boolean(data.needsHuman),
  };
}

export async function createTicket(
  credentials: SessionCredentials,
  issue: string,
  includeTranscript: boolean,
): Promise<TicketResult> {
  const payload = {
    ...credentials,
    subject: issue.trim().slice(0, 160),
    issue,
    transcriptConsent: includeTranscript,
  };
  const data = (await request("/api/tickets", {
    method: "POST",
    body: JSON.stringify(payload),
  })) as Record<string, unknown>;
  const ticket = (
    typeof data.ticket === "object" && data.ticket ? data.ticket : data
  ) as Record<string, unknown>;
  const id = String(ticket.id || ticket.ticketId || data.ticketId || "");
  if (!id)
    throw new SupportApiError(
      "The support request response did not include a ticket ID.",
      { code: "INVALID_RESPONSE" },
    );
  return { id, state: String(ticket.status) };
}

/** Returns session credentials when the server had to start a new session. */
export async function createLead(
  lead: { name: string; email: string; interest: string },
  credentials?: SessionCredentials,
): Promise<SessionCredentials | undefined> {
  const data = (await request("/api/leads", {
    method: "POST",
    body: JSON.stringify({ ...lead, consent: true, ...credentials }),
  })) as Partial<SessionCredentials>;
  return data.sessionId && data.sessionToken
    ? { sessionId: data.sessionId, sessionToken: data.sessionToken }
    : undefined;
}

export async function followUp(
  id: string,
  credentials: SessionCredentials,
  body: string,
) {
  await request("/api/tickets/" + encodeURIComponent(id) + "/replies", {
    method: "POST",
    body: JSON.stringify({ ...credentials, body }),
  });
}

export interface HumanReply {
  id: string;
  content: string;
  author: string;
  createdAt?: string;
}

export async function getTicketReplies(
  ticketId: string,
  credentials: SessionCredentials,
): Promise<{ status: string; replies: HumanReply[] }> {
  const data = (await request(
    `/api/tickets/${encodeURIComponent(ticketId)}/replies`,
    {
      headers: {
        "x-session-id": credentials.sessionId,
        "x-session-token": credentials.sessionToken,
      },
    },
  )) as Record<string, unknown>;
  const replies = Array.isArray(data.replies) ? data.replies : [];
  const items = replies.flatMap((reply, index) => {
    if (!reply || typeof reply !== "object") return [];
    const item = reply as Record<string, unknown>;
    const content = String(item.content || item.body || item.message || "");
    if (!content) return [];
    const authorType = String(
      item.author || item.authorType || item.sender || "agent",
    );
    return [
      {
        id: String(item.id || index),
        content,
        author:
          authorType === "agent"
            ? "Support agent"
            : authorType === "user"
              ? "You"
              : authorType,
        createdAt:
          typeof item.createdAt === "string" ? item.createdAt : undefined,
      },
    ];
  });
  return {
    status: String((data.ticket as { status: string }).status),
    replies: items,
  };
}
