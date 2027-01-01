"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Overview = {
  members: number;
  freelancers: number;
  clients: number;
  jobs_total: number;
  jobs_published: number;
  proposals_total: number;
  contracts_total: number;
  contracts_completed: number;
  reviews_total: number;
  reports_open: number;
  reports_reviewing: number;
  fees_due: number;
  fees_paid: number;
};

type AuditEvent = {
  id: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  created_at: string;
};

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL
  ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

const metrics: { key: keyof Overview; label: string; detail: string }[] = [
  { key: "members", label: "Members", detail: "Registered marketplace profiles" },
  { key: "freelancers", label: "Freelancers", detail: "Freelancer and dual-role profiles" },
  { key: "clients", label: "Clients", detail: "Client and dual-role profiles" },
  { key: "jobs_total", label: "Jobs", detail: "All marketplace jobs" },
  { key: "jobs_published", label: "Published jobs", detail: "Currently visible jobs" },
  { key: "proposals_total", label: "Proposals", detail: "Applications submitted" },
  { key: "contracts_total", label: "Contracts", detail: "All contract records" },
  { key: "contracts_completed", label: "Completed contracts", detail: "Mutually completed contracts" },
  { key: "reviews_total", label: "Reviews", detail: "Published contract reviews" },
  { key: "reports_open", label: "Open reports", detail: "Waiting for moderation" },
  { key: "reports_reviewing", label: "Reports reviewing", detail: "Currently being investigated" },
  { key: "fees_due", label: "Fees due", detail: "Fee ledger entries awaiting payment" },
  { key: "fees_paid", label: "Fees paid", detail: "Recorded paid fee entries" },
];

export default function AdminDashboardPage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [activity, setActivity] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!apiBaseUrl) {
        setError("The API URL is not configured in this static build.");
        setLoading(false);
        return;
      }
      try {
        const response = await fetch(`${apiBaseUrl}/api/admin/overview`, { credentials: "include" });
        const result = await response.json();
        if (!response.ok) {
          if (response.status === 401) throw new Error("Sign in with an administrator account to continue.");
          if (response.status === 403) throw new Error("This account does not have administrator access.");
          throw new Error(result?.error ?? "Could not load the admin dashboard.");
        }
        if (active) {
          setOverview(result.overview as Overview);
          setActivity(result.recentActivity as AuditEvent[]);
        }
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Could not load the admin dashboard.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  return (
    <main className="marketplace-page">
      <header className="profile-header">
        <Link className="wordmark" href="/">freelance<span>.</span></Link>
        <nav className="market-nav" aria-label="Main navigation">
          <Link href="/">Marketplace</Link>
          <Link href="/professionals/">Find talent</Link>
          <Link href="/jobs/">Find work</Link>
        </nav>
      </header>
      <section className="market-content">
        <Link className="professional-back" href="/">← Marketplace</Link>
        <div className="market-heading">
          <div>
            <p className="eyebrow">Private workspace · Admin</p>
            <h1>Control centre</h1>
            <p className="auth-description">A live operational overview of marketplace activity, moderation, contracts, and platform fees.</p>
          </div>
          <div className="admin-report-actions"><Link className="button button-secondary" href="/admin/users/">Manage members</Link><Link className="button button-secondary" href="/admin/operations/">Marketplace oversight</Link><Link className="button button-secondary" href="/admin/fees/">Fees and payments</Link><Link className="button button-secondary" href="/admin/skills/">Skill catalog</Link><Link className="button button-secondary" href="/admin/reports/">Open moderation queue</Link></div>
        </div>

        {error && <div className="form-error" role="alert">{error}</div>}
        {loading ? <p className="empty-state">Loading platform overview…</p> : overview && <>
          <div className="jobs-grid" style={{ marginTop: 32 }}>
            {metrics.map((metric) => (
              <article className="job-card" key={metric.key}>
                <p className="eyebrow">{metric.label}</p>
                <h2 style={{ fontSize: 34, margin: "14px 0 6px" }}>{overview[metric.key].toLocaleString()}</h2>
                <p className="job-description">{metric.detail}</p>
              </article>
            ))}
          </div>
          <section style={{ marginTop: 52 }}>
            <div className="market-heading">
              <div><p className="eyebrow">Security and accountability</p><h2>Recent admin activity</h2></div>
              <span className="job-client">Latest {activity.length} events</span>
            </div>
            {activity.length === 0 ? <p className="empty-state">No audit events have been recorded yet.</p> : <div className="my-jobs-list">
              {activity.map((event) => (
                <article className="my-job-card" key={event.id}>
                  <div className="my-job-heading">
                    <div><span className="job-status">{event.entity_type}</span><h2>{event.action.replaceAll(".", " ").replaceAll("_", " ")}</h2></div>
                    <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time>
                  </div>
                  <p className="job-description">Actor: {event.actor_user_id ?? "System"} · Record: {event.entity_id ?? "Not specified"}</p>
                </article>
              ))}
            </div>}
          </section>
        </>}
      </section>
    </main>
  );
}
