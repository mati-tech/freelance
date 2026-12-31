"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Proposal = {
  id: string;
  job_id: string;
  job_title: string;
  job_status: string;
  cover_letter: string;
  proposed_amount_minor: string;
  currency: string;
  status: string;
  created_at: string;
};

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL
  ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

export default function MyProposalsPage() {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!apiBaseUrl) {
        setError("The API URL is not configured in this static build.");
        setLoading(false);
        return;
      }
      try {
        const response = await fetch(`${apiBaseUrl}/api/proposals/mine`, { credentials: "include" });
        const result = await response.json();
        if (!response.ok) {
          const message = result?.error === "unauthorized" ? "Sign in to view your proposals."
            : result?.error === "freelancer_profile_required" ? "Create a freelancer profile to view proposals."
              : "Could not load your proposals.";
          throw new Error(message);
        }
        if (active) setProposals(result.proposals as Proposal[]);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Could not load your proposals.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function withdraw(proposalId: string) {
    setBusyId(proposalId);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/proposals/${proposalId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "withdrawn" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error ?? "Could not withdraw proposal.");
      setProposals((current) => current.map((proposal) => proposal.id === proposalId ? { ...proposal, status: "withdrawn" } : proposal));
      setNotice("Proposal withdrawn.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not withdraw proposal.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <main className="marketplace-page">
      <header className="profile-header">
        <Link className="wordmark" href="/">freelance<span>.</span></Link>
        <nav className="market-nav"><Link href="/jobs/">Find work</Link><Link href="/my-jobs/">My jobs</Link><Link href="/my-contracts/">My contracts</Link><Link href="/profile/">Profile</Link></nav>
      </header>
      <section className="market-content">
        <p className="eyebrow">Keep track of your conversations</p>
        <h1>My <em>proposals.</em></h1>
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="form-notice" role="status">{notice}</p>}
        {loading ? <p className="empty-state">Loading proposals…</p> : proposals.length === 0
          ? <p className="empty-state">You have not submitted any proposals yet. <Link href="/jobs/">Browse open jobs →</Link></p>
          : <div className="proposal-list">{proposals.map((proposal) => <article className="proposal-card" key={proposal.id}>
              <div className="proposal-card-top"><span className={`proposal-status status-${proposal.status}`}>{proposal.status}</span><span>{new Date(proposal.created_at).toLocaleDateString()}</span></div>
              <h2>{proposal.job_title}</h2><p className="proposal-job-status">Job status · {proposal.job_status}</p>
              <p>{proposal.cover_letter}</p>
              <strong>{(Number(proposal.proposed_amount_minor) / 100).toLocaleString(undefined, { style: "currency", currency: proposal.currency.trim() })}</strong>
              {["submitted", "shortlisted"].includes(proposal.status) && <button className="text-button text-danger" disabled={busyId === proposal.id} onClick={() => withdraw(proposal.id)}>{busyId === proposal.id ? "Withdrawing…" : "Withdraw proposal"}</button>}
            </article>)}</div>}
      </section>
    </main>
  );
}
