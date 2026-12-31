"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Contract } from "./types";
const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL
  ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

function ContractCard({ contract, onChanged }: { contract: Contract; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rating, setRating] = useState("5");

  const viewerConfirmed = contract.viewer_role === "client"
    ? Boolean(contract.client_completed_at)
    : Boolean(contract.freelancer_completed_at);
  const otherConfirmed = contract.viewer_role === "client"
    ? Boolean(contract.freelancer_completed_at)
    : Boolean(contract.client_completed_at);
  const counterparty = contract.viewer_role === "client" ? contract.freelancer_name : contract.client_name;

  async function action(name: "accept" | "cancel" | "complete") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/contracts/${contract.id}/${name}`, {
        method: "POST",
        credentials: "include",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error ?? "Could not update contract.");
      setNotice(name === "accept" ? "Contract accepted. Work can begin."
        : name === "cancel" ? "Pending contract cancelled."
          : result.contract.status === "completed" ? "Both parties confirmed. Contract completed."
            : "Your completion confirmation is saved.");
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update contract.");
    } finally {
      setBusy(false);
    }
  }

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/contracts/${contract.id}/reviews`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: Number(rating), comment: String(form.get("comment") ?? "") }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error ?? "Could not submit review.");
      setNotice("Review published.");
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not submit review.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="contract-card">
      <div className="contract-card-top">
        <span className={`contract-status status-${contract.status}`}>{contract.status}</span>
        <span className="job-client">{contract.viewer_role === "client" ? "You hired" : "You were hired by"} {counterparty ?? "the other party"}</span>
      </div>
      <h2>{contract.job_title}</h2>
      <p className="contract-amount">{(Number(contract.agreed_amount_minor) / 100).toLocaleString(undefined, { style: "currency", currency: contract.currency.trim() })}</p>
      <div className="contract-meta">
        <span>Contract {contract.id.slice(0, 8)}</span>
        {contract.started_at && <span>Started {new Date(contract.started_at).toLocaleDateString()}</span>}
        {contract.completed_at && <span>Completed {new Date(contract.completed_at).toLocaleDateString()}</span>}
      </div>
      {contract.status === "pending" && <div className="contract-actions">
        {contract.viewer_role === "freelancer" && <button className="button button-primary" disabled={busy} onClick={() => action("accept")}>Accept contract →</button>}
        {contract.viewer_role === "client" && <button className="text-button text-danger" disabled={busy} onClick={() => action("cancel")}>Cancel pending contract</button>}
      </div>}
      {contract.status === "active" && <div className="completion-panel">
        <p>{viewerConfirmed ? "You confirmed completion." : "Your completion confirmation is still needed."} {otherConfirmed ? "The other party has also confirmed." : "Waiting for the other party to confirm."}</p>
        {!viewerConfirmed && <button className="button button-primary" disabled={busy} onClick={() => action("complete")}>Confirm work completed →</button>}
      </div>}
      {contract.status === "completed" && <div className="review-panel">
        {contract.has_review ? <p className="form-notice">You have already reviewed this contract.</p> : <form className="review-form" onSubmit={submitReview}>
          <h3>Review {counterparty ?? "the other party"}</h3>
          <label className="form-field"><span>Your rating</span><select value={rating} onChange={(event) => setRating(event.target.value)}><option value="5">5 — Excellent</option><option value="4">4 — Very good</option><option value="3">3 — Good</option><option value="2">2 — Fair</option><option value="1">1 — Poor</option></select></label>
          <label className="form-field"><span>Public feedback (optional)</span><textarea name="comment" rows={3} maxLength={2000} placeholder="Share what went well and what others should know." /></label>
          <button className="button button-secondary" disabled={busy}>{busy ? "Publishing…" : "Publish review →"}</button>
        </form>}
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-notice" role="status">{notice}</p>}
    </article>
  );
}

export default function MyContractsPage() {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadContracts = useCallback(async () => {
    if (!apiBaseUrl) {
      setError("The API URL is not configured in this static build.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/contracts/mine`, { credentials: "include" });
      const result = await response.json();
      if (!response.ok) {
        const message = result?.error === "unauthorized" ? "Sign in to view your contracts."
          : "Could not load your contracts.";
        throw new Error(message);
      }
      setContracts(result.contracts as Contract[]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load your contracts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContracts();
  }, [loadContracts]);

  return (
    <main className="marketplace-page">
      <header className="profile-header">
        <Link className="wordmark" href="/">freelance<span>.</span></Link>
        <nav className="market-nav"><Link href="/jobs/">Find work</Link><Link href="/my-jobs/">My jobs</Link><Link href="/my-proposals/">My proposals</Link><Link href="/profile/">Profile</Link></nav>
      </header>
      <section className="market-content">
        <p className="eyebrow">Agreements and completed work</p>
        <h1>My <em>contracts.</em></h1>
        <p className="auth-description">Accept agreements, confirm completion with the other party, and leave a public review when the work is done.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        {loading ? <p className="empty-state">Loading contracts…</p> : contracts.length === 0
          ? <p className="empty-state">You do not have a contract yet. Accepted proposals will appear here when the client creates an agreement.</p>
          : <div className="contracts-grid">{contracts.map((contract) => <ContractCard key={contract.id} contract={contract} onChanged={loadContracts} />)}</div>}
      </section>
    </main>
  );
}
