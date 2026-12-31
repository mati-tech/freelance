"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Contract = {
  id: string; status: string; agreed_amount_minor: string; currency: string;
  job_title: string; client_name: string; freelancer_name: string;
  freelancer_profile_id: string; client_completed_at: string | null;
  freelancer_completed_at: string | null; my_review_count: number;
};
const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL
  ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

export default function MyContractsPage() {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [profileId, setProfileId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [ratings, setRatings] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!apiBaseUrl) { setError("The API URL is not configured in this static build."); setLoading(false); return; }
    setLoading(true); setError("");
    try {
      const [contractResponse, profileResponse] = await Promise.all([
        fetch(`${apiBaseUrl}/api/contracts/mine`, { credentials: "include" }),
        fetch(`${apiBaseUrl}/api/profiles/me`, { credentials: "include" }),
      ]);
      const contractBody = await contractResponse.json();
      const profileBody = await profileResponse.json();
      if (!contractResponse.ok) throw new Error(contractBody?.error === "unauthorized" ? "Sign in to view your contracts." : "Could not load contracts.");
      setContracts(contractBody.contracts as Contract[]);
      setProfileId(profileBody?.profile?.id ?? "");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not load contracts."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function action(path: string, body?: unknown) {
    setBusy(path); setError(""); setNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}${path}`, {
        method: "POST", credentials: "include",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error ?? "Action failed.");
      setNotice("Your update was saved."); await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Action failed."); }
    finally { setBusy(""); }
  }

  return <main className="marketplace-page">
    <header className="profile-header">
      <Link className="wordmark" href="/">freelance<span>.</span></Link>
      <nav className="market-nav"><Link href="/jobs/">Find work</Link><Link href="/my-jobs/">My jobs</Link><Link href="/my-proposals/">My proposals</Link><Link href="/profile/">Profile</Link></nav>
    </header>
    <section className="market-content">
      <p className="eyebrow">Work agreements</p>
      <h1>My <em>contracts.</em></h1>
      <p className="auth-description">Review agreements, confirm delivery together, and leave feedback after a contract is complete.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-notice" role="status">{notice}</p>}
      {loading ? <p className="empty-state">Loading contracts…</p> : contracts.length === 0
        ? <p className="empty-state">No contracts yet. A client can create one after accepting your proposal.</p>
        : <div className="my-jobs-list">{contracts.map((contract) => {
          const isFreelancer = contract.freelancer_profile_id === profileId;
          const myConfirmed = isFreelancer ? contract.freelancer_completed_at : contract.client_completed_at;
          const otherConfirmed = isFreelancer ? contract.client_completed_at : contract.freelancer_completed_at;
          return <article className="my-job-card" key={contract.id}>
            <div className="my-job-heading"><div><span className={`job-status status-${contract.status}`}>{contract.status}</span><h2>{contract.job_title}</h2></div>
              <strong>{(Number(contract.agreed_amount_minor) / 100).toLocaleString(undefined, { style: "currency", currency: contract.currency.trim() })}</strong>
            </div>
            <p className="job-description">{isFreelancer ? `Client: ${contract.client_name}` : `Freelancer: ${contract.freelancer_name}`}</p>
            {contract.status === "pending" && isFreelancer && <button className="button button-primary" disabled={busy !== ""} onClick={() => void action(`/api/contracts/${contract.id}/accept`)}>Accept contract</button>}
            {contract.status === "pending" && !isFreelancer && <p className="proposal-job-status">Waiting for the freelancer to accept.</p>}
            {contract.status === "active" && <div>
              <p className="proposal-job-status">{myConfirmed ? "You confirmed completion." : "Confirm when the work is delivered and accepted."} {otherConfirmed ? "The other party has also confirmed." : "Waiting for the other party's confirmation."}</p>
              {!myConfirmed && <button className="button button-primary" disabled={busy !== ""} onClick={() => void action(`/api/contracts/${contract.id}/confirm-completion`)}>Confirm completion</button>}
            </div>}
            {contract.status === "completed" && contract.my_review_count === 0 && <div className="proposal-form">
              <label className="form-field"><span>Your rating</span><select value={ratings[contract.id] ?? "5"} onChange={(event) => setRatings((current) => ({ ...current, [contract.id]: event.target.value }))}><option value="5">5 — Excellent</option><option value="4">4 — Good</option><option value="3">3 — Okay</option><option value="2">2 — Poor</option><option value="1">1 — Very poor</option></select></label>
              <label className="form-field"><span>Comment (optional)</span><textarea rows={3} maxLength={2000} value={comments[contract.id] ?? ""} onChange={(event) => setComments((current) => ({ ...current, [contract.id]: event.target.value }))} /></label>
              <button className="button button-primary" disabled={busy !== ""} onClick={() => void action(`/api/contracts/${contract.id}/reviews`, { rating: Number(ratings[contract.id] ?? "5"), comment: comments[contract.id] ?? "" })}>Submit review</button>
            </div>}
            {contract.status === "completed" && contract.my_review_count > 0 && <p className="proposal-job-status">You have submitted your review.</p>}
          </article>;
        })}</div>}
    </section>
  </main>;
}
