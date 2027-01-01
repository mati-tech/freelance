"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type ReportStatus = "open" | "reviewing" | "resolved" | "dismissed";
type Report = {
  id: string;
  reporter_profile_id: string;
  reporter_name: string;
  target_type: "profile" | "job" | "review";
  target_id: string;
  target_summary: string | null;
  target_context: string | null;
  reason: string;
  details: string | null;
  status: ReportStatus;
  moderator_note: string | null;
  created_at: string;
};

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL
  ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

const filters = [
  { value: "open", label: "Open" },
  { value: "reviewing", label: "Reviewing" },
  { value: "resolved", label: "Resolved" },
  { value: "dismissed", label: "Dismissed" },
  { value: "all", label: "All reports" },
];

export default function AdminReportsPage() {
  const [filter, setFilter] = useState("open");
  const [reports, setReports] = useState<Report[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    let active = true;
    async function loadReports() {
      if (!apiBaseUrl) {
        setError("The API URL is not configured in this static build.");
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      setNotice("");
      try {
        const query = filter === "all" ? "" : `?status=${encodeURIComponent(filter)}`;
        const response = await fetch(`${apiBaseUrl}/api/reports/admin${query}`, {
          credentials: "include",
        });
        const result = await response.json();
        if (!response.ok) {
          if (response.status === 401) throw new Error("Sign in with an administrator account to continue.");
          if (response.status === 403) throw new Error("This account is not on the marketplace moderator allowlist.");
          throw new Error(result?.error ?? "Could not load moderation reports.");
        }
        if (active) setReports(result.reports as Report[]);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Could not load moderation reports.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadReports();
    return () => { active = false; };
  }, [filter]);

  async function moderate(reportId: string, status: "reviewing" | "resolved" | "dismissed") {
    if (!apiBaseUrl || busyId) return;
    setBusyId(reportId);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/reports/admin/${encodeURIComponent(reportId)}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, moderatorNote: notes[reportId] ?? "" }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 401) throw new Error("Your session has expired. Sign in again.");
        if (response.status === 403) throw new Error("Moderator access is required.");
        throw new Error(result?.error ?? "Could not update this report.");
      }
      setReports((current) => {
        const updated = current.map((report) => report.id === reportId
          ? { ...report, status: result.report.status, moderator_note: result.report.moderator_note }
          : report);
        return filter !== "all" && status !== filter
          ? updated.filter((report) => report.id !== reportId)
          : updated;
      });
      setNotice("Moderation decision saved and added to the audit log.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update this report.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <main className="marketplace-page">
      <header className="profile-header">
        <Link className="wordmark" href="/">freelance<span>.</span></Link>
        <nav className="market-nav" aria-label="Main navigation">
          <Link href="/admin/">Admin control centre</Link>
          <Link href="/admin/operations/">Operations</Link>
          <Link href="/">Marketplace</Link>
          <Link href="/professionals/">Find talent</Link>
          <Link href="/jobs/">Find work</Link>
        </nav>
      </header>
      <section className="market-content admin-moderation">
        <Link className="professional-back" href="/admin/">← Admin control centre</Link>
        <div className="admin-moderation-heading">
          <div>
            <p className="eyebrow">Private workspace</p>
            <h1>Moderation reports</h1>
            <p>Review member reports. Every decision is recorded in the audit log.</p>
          </div>
          <label className="admin-filter">
            <span>Show</span>
            <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter reports by status">
              {filters.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}
            </select>
          </label>
        </div>

        {error && <div className="admin-alert" role="alert">{error}</div>}
        {notice && <div className="admin-notice" role="status">{notice}</div>}
        {loading ? <p className="empty-state">Loading moderation queue…</p>
          : !error && reports.length === 0 ? <div className="empty-state">No reports in this view.</div>
          : <div className="admin-report-list">
            {reports.map((report) => (
              <article className="admin-report-card" key={report.id}>
                <div className="admin-report-top">
                  <div>
                    <span className={`admin-status admin-status-${report.status}`}>{report.status}</span>
                    <h2>{report.reason.replaceAll("_", " ")}</h2>
                  </div>
                  <time dateTime={report.created_at}>{new Date(report.created_at).toLocaleString()}</time>
                </div>
                <dl className="admin-report-meta">
                  <div><dt>Reported by</dt><dd>{report.reporter_name || "Marketplace member"}</dd></div>
                  <div><dt>Content type</dt><dd>{report.target_type}</dd></div>
                  <div><dt>Target ID</dt><dd><code>{report.target_id}</code></dd></div>
                </dl>
                {report.target_summary && <p className="admin-report-target"><strong>{report.target_summary}</strong>{report.target_context && <span>{report.target_context}</span>}</p>}
                {report.details && <p className="admin-report-details">{report.details}</p>}
                {report.moderator_note && <p className="admin-report-existing-note"><strong>Moderator note:</strong> {report.moderator_note}</p>}
                {(report.status === "open" || report.status === "reviewing") && <>
                  <label className="admin-note-label" htmlFor={`note-${report.id}`}>Moderator note (optional)</label>
                  <textarea id={`note-${report.id}`} maxLength={2000} rows={3}
                    value={notes[report.id] ?? ""}
                    onChange={(event) => setNotes((current) => ({ ...current, [report.id]: event.target.value }))}
                    placeholder="Record the context for this decision." />
                  <div className="admin-report-actions">
                    {report.status === "open" && <button className="button button-secondary" disabled={busyId === report.id || Boolean(busyId)} onClick={() => void moderate(report.id, "reviewing")}>Mark reviewing</button>}
                    <button className="button button-primary" disabled={busyId === report.id || Boolean(busyId)} onClick={() => void moderate(report.id, "resolved")}>Resolve</button>
                    <button className="button button-secondary" disabled={busyId === report.id || Boolean(busyId)} onClick={() => void moderate(report.id, "dismissed")}>Dismiss</button>
                  </div>
                </>}
              </article>
            ))}
          </div>}
      </section>
    </main>
  );
}
