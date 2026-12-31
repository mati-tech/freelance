"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";

type AuthMode = "sign-in" | "sign-up";

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL
  ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

export function AuthForm({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isSignUp = mode === "sign-up";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!apiBaseUrl) {
      setError("The API URL is not configured in this static build.");
      return;
    }

    const form = new FormData(event.currentTarget);
    const payload = {
      ...(isSignUp ? { name: String(form.get("name") ?? "").trim() } : {}),
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    };

    setBusy(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/${isSignUp ? "sign-up" : "sign-in"}/email`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message = typeof result === "object" && result !== null && "message" in result
          ? String(result.message)
          : "Authentication failed. Check your details and try again.";
        setError(message);
        return;
      }
      router.push("/profile/");
      router.refresh();
    } catch {
      setError("Could not reach the API. Check the API URL and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <Link className="wordmark" href="/">freelance<span>.</span></Link>
        <p className="eyebrow">{isSignUp ? "A good place to begin" : "Welcome back"}</p>
        <h1>{isSignUp ? <>Create your <em>account.</em></> : <>Good to see <em>you again.</em></>}</h1>
        <p className="auth-description">
          {isSignUp
            ? "Join for free. Build your profile and find the right people to work with."
            : "Sign in to continue to your profile and marketplace."}
        </p>
        <form className="auth-form" onSubmit={submit}>
          {isSignUp && (
            <label className="form-field">
              <span>Your name</span>
              <input name="name" type="text" autoComplete="name" minLength={2} maxLength={80} required />
            </label>
          )}
          <label className="form-field">
            <span>Email address</span>
            <input name="email" type="email" autoComplete="email" maxLength={254} required />
          </label>
          <label className="form-field">
            <span>Password</span>
            <input name="password" type="password" autoComplete={isSignUp ? "new-password" : "current-password"} minLength={8} maxLength={128} required />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary auth-submit" type="submit" disabled={busy}>
            {busy ? "Please wait…" : isSignUp ? "Create free account" : "Sign in"}
            <span aria-hidden="true">→</span>
          </button>
        </form>
        <p className="auth-switch">
          {isSignUp ? "Already have an account?" : "New to Freelance?"}{" "}
          <Link href={isSignUp ? "/sign-in/" : "/sign-up/"}>
            {isSignUp ? "Sign in" : "Create an account"}
          </Link>
        </p>
        <Link className="back-home" href="/">← Back to home</Link>
      </section>
    </main>
  );
}
