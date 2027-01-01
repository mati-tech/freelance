"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

type View = "profiles" | "jobs" | "proposals" | "contracts";
type ProfileRow = { profile_id: string; display_name: string; kind: string; visibility: string; headline: string | null; country_code: string | null; skills_count: number; portfolio_count: number; created_at: string };
type JobRow = { job_id: string; title: string; description: string; status: string; client_name: string; proposal_count: number; budget_min_minor: number | null; budget_max_minor: number | null; currency: string | null; created_at: string };
type ProposalRow = { proposal_id: string; job_title: string; client_name: string; freelancer_name: string; cover_letter: string; proposed_amount_minor: number; currency: string; status: string; created_at: string };
type ContractRow = { contract_id: string; job_title: string; client_name: string; freelancer_name: string; status: string; agreed_amount_minor: number; currency: string; client_completed_at: string | null; freelancer_completed_at: string | null; completed_at: string | null; fee_records: number; fees_due: number; created_at: string };
type OperationRow = ProfileRow | JobRow | ProposalRow | ContractRow;
const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");
const views: { id: View; label: string; description: string }[] = [
  { id: "profiles", label: "Profiles", description: "Profile visibility, skills, and portfolio coverage." },
  { id: "jobs", label: "Jobs", description: "Published, paused, filled, cancelled, and draft job posts." },
  { id: "proposals", label: "Proposals", description: "Applications, proposed amounts, and client decisions." },
  { id: "contracts", label: "Contracts", description: "Contract status, mutual completion confirmations, and fee-record counts." },
];
const statuses: Record<View, { value: string; label: string }[]> = {
  profiles: [{ value: "", label: "All profiles" }],
  jobs: [{ value: "", label: "All job statuses" }, ...["draft","published","paused","filled","cancelled"].map((value) => ({ value, label: value }))],
  proposals: [{ value: "", label: "All proposal statuses" }, ...["submitted","shortlisted","accepted","rejected","withdrawn"].map((value) => ({ value, label: value }))],
  contracts: [{ value: "", label: "All contract statuses" }, ...["pending","active","completed","cancelled"].map((value) => ({ value, label: value }))],
};
function date(value: string) { return new Date(value).toLocaleString(); }
function money(amount: number | null, currency: string | null) {
  if (amount === null || !currency) return "No budget specified";
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount / 100);
}

export default function AdminOperationsPage() {
  const [view, setView] = useState<View>("profiles");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState<OperationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!apiBaseUrl) { setError("The API URL is not configured in this static build."); setLoading(false); return; }
      setLoading(true); setError("");
      const params = new URLSearchParams({ search: query, limit: "50" });
      if (status) params.set("status", status);
      try {
        const response = await fetch(apiBaseUrl + "/api/admin/" + view + "?" + params.toString(), { credentials: "include" });
        const result = await response.json();
        if (!response.ok) {
          if (response.status === 401) throw new Error("Sign in with an administrator account to continue.");
          if (response.status === 403) throw new Error("Admin manager access is required for operational records.");
          throw new Error(result?.error ?? "Could not load operational records.");
        }
        if (active) setRows(result[view] as OperationRow[]);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Could not load operational records.");
      } finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [view, query, status]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery(search.trim());
  }

  return <main className="marketplace-page">
    <header className="profile-header">
      <Link className="wordmark" href="/">freelance<span>.</span></Link>
      <nav className="market-nav" aria-label="Admin navigation">
        <Link href="/admin/">Control centre</Link><Link href="/admin/users/">Members</Link><Link href="/admin/reports/">Moderation</Link><Link href="/admin/fees/">Fees and payments</Link><Link href="/">Marketplace</Link>
      </nav>
    </header>
    <section className="market-content admin-moderation">
      <Link className="professional-back" href="/admin/">← Admin control centre</Link>
      <div className="admin-moderation-heading">
        <div><p className="eyebrow">Admin operations · Read only</p><h1>Marketplace oversight</h1><p>Inspect profiles, job posts, applications, and contracts. Every data view is recorded in the admin audit log.</p></div>
      </div>
      <div className="admin-report-actions" role="tablist" aria-label="Marketplace record type">
        {views.map((item) => <button key={item.id} type="button" role="tab" aria-selected={view === item.id} className={view === item.id ? "button button-primary" : "button button-secondary"} onClick={() => { setView(item.id); setStatus(""); }}>{item.label}</button>)}
      </div>
      <p className="auth-description">{views.find((item) => item.id === view)?.description} Showing up to 50 records per search.</p>
      <form className="job-search" onSubmit={submitSearch}>
        <input aria-label="Search marketplace records" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search title or participant name" />
        <button className="button button-primary" type="submit">Search</button>
        <label className="admin-filter"><span>Status</span><select aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value)}>{statuses[view].map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
      </form>
      {error && <div className="admin-alert" role="alert">{error}</div>}
      {loading ? <p className="empty-state">Loading marketplace records…</p> : !error && rows.length === 0 ? <p className="empty-state">No matching records found.</p> :
        <div className="admin-report-list">
          {view === "profiles" && (rows as ProfileRow[]).map((row) => <article className="admin-report-card" key={row.profile_id}>
            <div className="admin-report-top"><div><span className="admin-status admin-status-resolved">{row.visibility}</span><h2>{row.display_name}</h2></div><time dateTime={row.created_at}>Created {date(row.created_at)}</time></div>
            <dl className="admin-report-meta"><div><dt>Profile type</dt><dd>{row.kind}</dd></div><div><dt>Country</dt><dd>{row.country_code ?? "Not set"}</dd></div><div><dt>Skills / portfolio</dt><dd>{row.skills_count} skills · {row.portfolio_count} projects</dd></div></dl>
            <p className="job-description">{row.headline ?? "No professional headline"}</p><p className="job-description">Profile ID: <code>{row.profile_id}</code></p>
          </article>)}
          {view === "jobs" && (rows as JobRow[]).map((row) => <article className="admin-report-card" key={row.job_id}>
            <div className="admin-report-top"><div><span className="admin-status admin-status-reviewing">{row.status}</span><h2>{row.title}</h2></div><time dateTime={row.created_at}>{date(row.created_at)}</time></div>
            <dl className="admin-report-meta"><div><dt>Client</dt><dd>{row.client_name}</dd></div><div><dt>Proposals</dt><dd>{row.proposal_count}</dd></div><div><dt>Budget</dt><dd>{money(row.budget_min_minor, row.currency)}{row.budget_max_minor !== null ? " – " + money(row.budget_max_minor, row.currency) : ""}</dd></div></dl>
            <p className="admin-report-details">{row.description}</p><p className="job-description">Job ID: <code>{row.job_id}</code></p>
          </article>)}
          {view === "proposals" && (rows as ProposalRow[]).map((row) => <article className="admin-report-card" key={row.proposal_id}>
            <div className="admin-report-top"><div><span className="admin-status admin-status-reviewing">{row.status}</span><h2>{row.job_title}</h2></div><time dateTime={row.created_at}>{date(row.created_at)}</time></div>
            <dl className="admin-report-meta"><div><dt>Client</dt><dd>{row.client_name}</dd></div><div><dt>Freelancer</dt><dd>{row.freelancer_name}</dd></div><div><dt>Proposed amount</dt><dd>{money(row.proposed_amount_minor, row.currency)}</dd></div></dl>
            <p className="admin-report-details">{row.cover_letter}</p><p className="job-description">Proposal ID: <code>{row.proposal_id}</code></p>
          </article>)}
          {view === "contracts" && (rows as ContractRow[]).map((row) => <article className="admin-report-card" key={row.contract_id}>
            <div className="admin-report-top"><div><span className="admin-status admin-status-resolved">{row.status}</span><h2>{row.job_title}</h2></div><time dateTime={row.created_at}>{date(row.created_at)}</time></div>
            <dl className="admin-report-meta"><div><dt>Client</dt><dd>{row.client_name}</dd></div><div><dt>Freelancer</dt><dd>{row.freelancer_name}</dd></div><div><dt>Agreed amount</dt><dd>{money(row.agreed_amount_minor, row.currency)}</dd></div></dl>
            <p className="job-description">Client completion: {row.client_completed_at ? date(row.client_completed_at) : "Not confirmed"}</p>
            <p className="job-description">Freelancer completion: {row.freelancer_completed_at ? date(row.freelancer_completed_at) : "Not confirmed"}</p>
            <p className="job-description">Fee records: {row.fee_records} · Fees due: {row.fees_due}</p>
            <p className="job-description">Contract ID: <code>{row.contract_id}</code></p>
          </article>)}
        </div>}
    </section>
  </main>;
}
