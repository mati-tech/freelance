"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Proposal = {
  id: string;
  freelancer_profile_id: string;
  cover_letter: string;
  proposed_amount_minor: string;
  currency: string;
  status: string;
  freelancer_name: string | null;
  contract_id: string | null;
};

type Job = {
  id: string;
  title: string;
  description: string;
  status: string;
  budget_min_minor: string | null;
  budget_max_minor: string | null;
  currency: string | null;
  proposals: Proposal[];
};

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL
  ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

export default function MyJobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadJobs = useCallback(async () => {
    if (!apiBaseUrl) {
      setError("The API URL is not configured in this static build.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/jobs/mine`, { credentials: "include" });
      const result = await response.json();
      if (!response.ok) {
        const message = result?.error === "unauthorized" ? "Sign in to manage your jobs."
          : result?.error === "client_profile_required" ? "Create a client profile to manage jobs."
            : "Could not load your jobs.";
        throw new Error(message);
      }
      const jobRows = result.jobs as Omit<Job, "proposals">[];
      const jobsWithProposals = await Promise.all(jobRows.map(async (job) => {
        const proposalResponse = await fetch(`${apiBaseUrl}/api/jobs/${job.id}/proposals`, { credentials: "include" });
        const proposalResult = await proposalResponse.json();
        if (!proposalResponse.ok) throw new Error("Could not load proposals for one of your jobs.");
        return { ...job, proposals: proposalResult.proposals as Proposal[] };
      }));
      setJobs(jobsWithProposals);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load your jobs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  async function createContract(proposalId: string) {
    setBusyId(proposalId);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/contracts`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proposalId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error === "contract_already_exists_for_job" ? "A contract already exists for this job." : "Could not create the contract.");
      setJobs((current) => current.map((job) => ({
        ...job,
        proposals: job.proposals.map((proposal) => proposal.id === proposalId ? { ...proposal, contract_id: result.contract.id } : proposal),
      })));
      setNotice("Contract created. The freelancer can now accept it.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the contract.");
    } finally {
      setBusyId("");
    }
  }

  async function updateProposal(proposalId: string, status: "shortlisted" | "accepted" | "rejected") {
    setBusyId(proposalId);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/proposals/${proposalId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error ?? "Could not update proposal.");
      setNotice(status === "accepted" ? "Proposal accepted. The job is now marked as filled." : `Proposal ${status}.`);
      await loadJobs();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update proposal.");
    } finally {
      setBusyId("");
    }
  }

  async function updateJob(jobId: string, status: "published" | "paused" | "cancelled") {
    setBusyId(jobId);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/jobs/${jobId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error ?? "Could not update job.");
      setNotice(`Job ${status}.`);
      await loadJobs();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update job.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <main className="marketplace-page">
      <header className="profile-header">
        <Link className="wordmark" href="/">freelance<span>.</span></Link>
        <nav className="market-nav"><Link href="/jobs/">Find work</Link><Link href="/post-job/">Post a job</Link><Link href="/my-proposals/">My proposals</Link><Link href="/my-contracts/">My contracts</Link><Link href="/profile/">Profile</Link></nav>
      </header>
      <section className="market-content">
        <p className="eyebrow">Your hiring workspace</p>
        <div className="market-heading"><div><h1>My <em>jobs.</em></h1><p className="auth-description">Manage your listings and review proposals from independent professionals.</p></div><Link className="button button-primary" href="/post-job/">Post a job →</Link></div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="form-notice" role="status">{notice}</p>}
        {loading ? <p className="empty-state">Loading your jobs…</p> : jobs.length === 0
          ? <p className="empty-state">You have not posted a job yet. <Link href="/post-job/">Create your first listing →</Link></p>
          : <div className="my-jobs-list">{jobs.map((job) => <article className="my-job-card" key={job.id}>
              <div className="my-job-heading"><div><span className={`job-status status-${job.status}`}>{job.status}</span><h2>{job.title}</h2></div>
                <div className="job-actions">
                  {job.status === "draft" && <button className="text-button" disabled={busyId === job.id} onClick={() => updateJob(job.id, "published")}>Publish</button>}
                  {job.status === "published" && <button className="text-button" disabled={busyId === job.id} onClick={() => updateJob(job.id, "paused")}>Pause</button>}
                  {job.status === "paused" && <button className="text-button" disabled={busyId === job.id} onClick={() => updateJob(job.id, "published")}>Resume</button>}
                  {["draft", "published", "paused"].includes(job.status) && <button className="text-button text-danger" disabled={busyId === job.id} onClick={() => updateJob(job.id, "cancelled")}>Cancel</button>}
                </div>
              </div>
              <p className="job-description">{job.description}</p>
              <div className="proposal-count">{job.proposals.length} proposal{job.proposals.length === 1 ? "" : "s"}</div>
              {job.proposals.length > 0 && <div className="job-proposals">{job.proposals.map((proposal) => <div className="job-proposal" key={proposal.id}>
                <div className="job-proposal-main"><div className="proposal-card-top"><strong>{proposal.freelancer_name ?? "Freelancer"}</strong><span className={`proposal-status status-${proposal.status}`}>{proposal.status}</span></div>
                  <p>{proposal.cover_letter}</p><b>{(Number(proposal.proposed_amount_minor) / 100).toLocaleString(undefined, { style: "currency", currency: proposal.currency.trim() })}</b></div>
                {proposal.status === "accepted" && (proposal.contract_id
                  ? <Link className="text-button" href="/my-contracts/">Open contract →</Link>
                  : <button className="text-button" disabled={busyId === proposal.id} onClick={() => createContract(proposal.id)}>Create contract →</button>)}
                {["submitted", "shortlisted"].includes(proposal.status) && <div className="proposal-actions">
                  {proposal.status === "submitted" && <button className="text-button" disabled={busyId === proposal.id} onClick={() => updateProposal(proposal.id, "shortlisted")}>Shortlist</button>}
                  {job.status === "published" && <button className="text-button" disabled={busyId === proposal.id} onClick={() => updateProposal(proposal.id, "accepted")}>Accept</button>}
                  <button className="text-button text-danger" disabled={busyId === proposal.id} onClick={() => updateProposal(proposal.id, "rejected")}>Decline</button>
                </div>}
              </div>)}</div>}
            </article>)}</div>}
      </section>
    </main>
  );
}
