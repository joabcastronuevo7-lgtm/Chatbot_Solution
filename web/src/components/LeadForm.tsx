import { useState } from "react";
import type { FormEvent } from "react";
import { LoaderCircle, Mail, X } from "lucide-react";
import { createLead } from "../lib/api";
import type { SessionCredentials } from "../lib/api";

export default function LeadForm({
  credentials,
  onSession,
  onDone,
  onClose,
}: {
  credentials?: SessionCredentials;
  onSession: (credentials: SessionCredentials) => void;
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [interest, setInterest] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const session = await createLead(
        { name: name.trim(), email: email.trim(), interest: interest.trim() },
        credentials,
      );
      if (session) onSession(session);
      onDone(`Thanks, ${name.trim()}! The team can now email you.`);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Your details were not sent.",
      );
      setBusy(false);
    }
  };

  return (
    <form className="escalation-form lead-form" onSubmit={submit}>
      <div>
        <strong>Get updates</strong>
        <button type="button" onClick={onClose} aria-label="Cancel updates form">
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <label htmlFor="lead-name">Name</label>
      <input
        id="lead-name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={80}
        autoComplete="name"
        autoFocus
        required
      />
      <label htmlFor="lead-email">Email</label>
      <input
        id="lead-email"
        type="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        maxLength={254}
        autoComplete="email"
        required
      />
      <label htmlFor="lead-interest">What are you interested in? (optional)</label>
      <input
        id="lead-interest"
        value={interest}
        onChange={(event) => setInterest(event.target.value)}
        maxLength={200}
        placeholder="For example, the launch date"
      />
      <label className="consent-row">
        <input
          type="checkbox"
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          required
        />
        <span>Kalsada may save these details and email me about this.</span>
      </label>
      {error && (
        <p className="lead-form__error" role="alert">
          {error}
        </p>
      )}
      <button className="button button--gold" disabled={busy}>
        {busy ? (
          <LoaderCircle className="spin" size={17} aria-hidden="true" />
        ) : (
          <Mail size={17} aria-hidden="true" />
        )}
        Send my details
      </button>
      <small>Under 18? Ask a parent or guardian before sharing your email.</small>
    </form>
  );
}
