"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL
  ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

export default function PostJobPage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!apiBaseUrl) {
      setError("The API URL is not configured in this static build.");
      return;
    }
    const form = new FormData(event.currentTarget);
    const minValue = String(form.get("budgetMin") ?? "").trim();
    const maxValue = String(form.get("budgetMax") ?? "").trim();
    const currency = String(form.get("currency") ?? "").trim().toUpperCase();
    if (Boolean(minValue || maxValue) && !/^[A-Z]{3}$/.test(currency)) {
      setError("Choose a three-letter currency when you add a budget.");
      return;
    }
    const payload = {
      title: String(form.get("title") ?? "").trim(),
      description: String(form.get("description") ?? "").trim(),
      budgetMinMinor: minValue ? Math.round(Number(minValue) * 100) : null,
      budgetMaxMinor: maxValue ? Math.round(Number(maxValue) * 100) : null,
      currency: minValue || maxValue ? currency : null,
    };

    setBusy(true);
    try {
      const created = await fetch(`${apiBaseUrl}/api/jobs`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const createdResult = await created.json();
      if (!created.ok) {
        const message = createdResult?.error === "unauthorized"
          ? "Sign in to post a job."
          : createdResult?.error === "client_profile_required"
            ? "Create a client profile before posting a job."
            : "Could not create your job. Check the details and try again.";
        throw new Error(message);
      }

      const published = await fetch(`${apiBaseUrl}/api/jobs/${createdResult.job.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "published" }),
      });
      if (!published.ok) {
        throw new Error("Your draft was saved, but it could not be published. Please try again from your job list.");
      }
      router.push("/my-jobs/");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not publish your job.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="marketplace-page">
      <header className="profile-header">
        <Link className="wordmark" href="/">freelance<span>.</span></Link>
        <Link className="text-button" href="/jobs/">Browse jobs</Link>
      </header>
      <section className="market-content narrow-content">
        <p className="eyebrow">Find the right person for the work</p>
        <h1>Post a <em>project.</em></h1>
        <p className="auth-description">Posting is free. Describe the outcome you need, set an optional budget, and review proposals from independent professionals.</p>
        <form className="profile-form" onSubmit={submit}>
          <label className="form-field"><span>Project title</span><input name="title" minLength={5} maxLength={140} required placeholder="e.g. Build a customer dashboard" /></label>
          <label className="form-field"><span>What needs to be done?</span><textarea name="description" rows={7} minLength={30} maxLength={10000} required placeholder="Describe the work, expected outcome, and any important requirements." /></label>
          <div className="profile-fields">
            <label className="form-field"><span>Minimum budget (optional)</span><input name="budgetMin" type="number" min="0" step="0.01" /></label>
            <label className="form-field"><span>Maximum budget (optional)</span><input name="budgetMax" type="number" min="0" step="0.01" /></label>
          </div>
          <label className="form-field"><span>Budget currency</span><input name="currency" maxLength={3} placeholder="EUR" /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary" type="submit" disabled={busy}>{busy ? "Publishing…" : "Publish job →"}</button>
        </form>
      </section>
    </main>
  );
}
