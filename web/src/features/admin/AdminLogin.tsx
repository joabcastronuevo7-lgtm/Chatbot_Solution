import { supabase } from "../../lib/support";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { Brand } from "../../components/Layout";

export default function AdminLogin({
  onAuthenticate,
}: {
  onAuthenticate: (token: string) => void;
}) {
  const [token, setToken] = useState("");

  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: token,
      });
      if (error || !data.session) {
        setError("Sign-in failed. Check your email and password.");
        return;
      }
      onAuthenticate(data.session.access_token);
      return;
    }
    if (token.trim()) onAuthenticate(token.trim());
  };

  return (
    <main className="admin-login">
      <Brand />
      <form onSubmit={submit} className="admin-card">
        <h1>Sign in</h1>
        {supabase && (
          <div className="admin-field">
            <label htmlFor="admin-email">Email</label>
            <input
              id="admin-email"
              type="email"
              autoComplete="username"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        )}
        <div className="admin-field">
          <label htmlFor="admin-token">
            {supabase ? "Password" : "Development token"}
          </label>
          <input
            id="admin-token"
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            autoComplete="current-password"
            required
            autoFocus={!supabase}
          />
        </div>
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
        <button
          className="admin-primary"
          type="submit"
          disabled={!token.trim()}
        >
          Sign in
        </button>
      </form>
      <Link to="/">Back to the website</Link>
    </main>
  );
}
