"use client";

import { useState } from "react";
import type { FormEvent } from "react";

export type Job = {
  id: string;
  title: string;
  description: string;
  status: string;
  budget_min_minor: string | null;
  budget_max_minor: string | null;
  currency: string | null;
  client_name: string | null;
};

export function JobCard({ job, apiBaseUrl }: { job: Job; apiBaseUrl: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amount = Number(form.get("amount"));
    const currency = String(form.get("currency") ?? "").trim().toUpperCase();
    const coverLetter = String(form.get("coverLetter") ?? "").trim();
    if (!Number.isSafeInteger(Math.round(amount * 100)) || amount < 0 || !/^[A-Z]{3}$/.test(currency)) {
      setError("Enter a valid proposal amount and three-letter currency.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/jobs/${job.id}/proposals`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          coverLetter,
          proposedAmountMinor: Math.round(amount * 100),
          currency,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        const messages: Record<string, string> = {
          unauthorized: "Sign in as a freelancer to apply.",
          freelancer_profile_required: "Create a freelancer profile before applying.",
          proposal_already_submitted: "You have already applied to this job.",
          cannot_apply_to_own_job: "You cannot apply to your own job.",
          proposal_currency_must_match_job: "Your proposal currency must match the job budget currency.",
        };
        throw new Error(messages[result?.error] ?? "Could not submit your proposal.");
      }
      setNotice("Proposal submitted. You can track it in My proposals.");
      formElement.reset();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not submit your proposal.");
    } finally {
      setBusy(false);
    }
  }

  const budget = job.currency
    ? [job.budget_min_minor, job.budget_max_minor].filter((value) => value !== null)
      .map((value) => (Number(value) / 100).toLocaleString(undefined, { style: "currency", currency: job.currency?.trim() ?? "EUR" }))
      .join(" – ")
    : "Budget open";

  return (
    <article className="job-card">
      <div className="job-card-top">
        <span className="job-budget">{budget || "Budget open"}</span>
        <span className="job-client">{job.client_name ?? "Client"}</span>
      </div>
      <h2>{job.title}</h2>
      <p className="job-description">{job.description}</p>
      <details className="apply-details">
        <summary>Send a proposal <span aria-hidden="true">＋</span></summary>
        <form className="proposal-form" onSubmit={apply}>
          <label className="form-field">
            <span>Your proposal amount</span>
            <input name="amount" type="number" min="0" step="0.01" required defaultValue={job.budget_min_minor ? (Number(job.budget_min_minor) / 100).toFixed(2) : ""} />
          </label>
          <label className="form-field">
            <span>Currency</span>
            <input name="currency" maxLength={3} required defaultValue={job.currency?.trim() ?? "EUR"} />
          </label>
          <label className="form-field">
            <span>Why are you a good fit?</span>
            <textarea name="coverLetter" minLength={30} maxLength={5000} rows={4} required placeholder="Share relevant experience and how you would approach the work." />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          {notice && <p className="form-notice" role="status">{notice}</p>}
          <button className="button button-primary" disabled={busy}>{busy ? "Sending…" : "Submit proposal →"}</button>
        </form>
      </details>
    </article>
  );
}
