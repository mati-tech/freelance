"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { JobCard } from "../components/job-card";
import type { Job } from "../components/job-card";

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL
  ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

export default function JobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadJobs = useCallback(async (search = "") => {
    if (!apiBaseUrl) {
      setError("The API URL is not configured in this static build.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/jobs?q=${encodeURIComponent(search)}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error ?? "Could not load jobs");
      setJobs(result.jobs as Job[]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load jobs");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadJobs(query.trim());
  }

  return (
    <main className="marketplace-page">
      <header className="profile-header">
        <Link className="wordmark" href="/">freelance<span>.</span></Link>
        <nav className="market-nav">
          <Link href="/jobs/">Find work</Link>
          <Link href="/post-job/">Post a job</Link>
          <Link href="/my-jobs/">My jobs</Link>
          <Link href="/my-proposals/">My proposals</Link>
          <Link href="/my-contracts/">My contracts</Link>
          <Link href="/profile/">Profile</Link>
        </nav>
      </header>
      <section className="market-content">
        <p className="eyebrow">Opportunities worth your time</p>
        <div className="market-heading">
          <div><h1>Find your next <em>great project.</em></h1><p className="auth-description">Explore open work from clients looking for independent expertise.</p></div>
          <Link className="button button-secondary" href="/post-job/">I need to hire →</Link>
        </div>
        <form className="job-search" onSubmit={search}>
          <input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={100} placeholder="Search projects, skills, or keywords" aria-label="Search jobs" />
          <button className="button button-primary" type="submit">Search</button>
        </form>
        {error && <p className="form-error" role="alert">{error}</p>}
        {loading ? <p className="empty-state">Loading open jobs…</p> : jobs.length === 0
          ? <p className="empty-state">No open jobs found. Try another search, or check back soon.</p>
          : <div className="jobs-grid">{jobs.map((job) => <JobCard key={job.id} job={job} apiBaseUrl={apiBaseUrl} />)}</div>}
      </section>
    </main>
  );
}
