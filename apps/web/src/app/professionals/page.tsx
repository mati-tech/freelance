"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

type Skill = { id: string; name: string; slug: string };

type Professional = {
  id: string;
  display_name: string;
  headline: string | null;
  bio: string | null;
  country_code: string | null;
  timezone: string | null;
  hourly_rate_minor: string | null;
  currency: string | null;
  average_rating: string | number;
  review_count: number;
};

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL
  ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

function formatRate(profile: Professional) {
  if (profile.hourly_rate_minor === null || !profile.currency) return "Rate not listed";
  return `${(Number(profile.hourly_rate_minor) / 100).toLocaleString(undefined, {
    style: "currency", currency: profile.currency.trim(),
  })} / hr`;
}

export default function ProfessionalsPage() {
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [skill, setSkill] = useState("");
  const [skillCatalog, setSkillCatalog] = useState<Skill[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (search: string, countryCode: string, skillSlug: string, currentPage: number) => {
    if (!apiBaseUrl) {
      setError("The API URL is not configured in this static build.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ q: search, country: countryCode, skill: skillSlug, page: String(currentPage) });
      const response = await fetch(`${apiBaseUrl}/api/profiles?${params}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error ?? "Could not load professionals.");
      const nextProfiles = result.profiles as Professional[];
      setProfessionals((current) => currentPage === 1 ? nextProfiles : [...current, ...nextProfiles]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load professionals.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load("", "", "", 1);
    if (apiBaseUrl) void fetch(`${apiBaseUrl}/api/profiles/skills`)
      .then(async (response) => response.ok ? response.json() : { skills: [] })
      .then((result) => setSkillCatalog(Array.isArray(result.skills) ? result.skills as Skill[] : []))
      .catch(() => undefined);
  }, [load]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    void load(query.trim(), country.trim().toUpperCase(), skill, 1);
  }

  return (
    <main className="marketplace-page">
      <header className="profile-header">
        <Link className="wordmark" href="/">freelance<span>.</span></Link>
        <nav className="market-nav" aria-label="Main navigation">
          <Link href="/jobs/">Find work</Link>
          <Link href="/professionals/">Find talent</Link>
          <Link href="/post-job/">Post a job</Link>
          <Link href="/sign-in/">Sign in</Link>
        </nav>
      </header>
      <section className="market-content">
        <p className="eyebrow">Independent talent, thoughtfully found</p>
        <div className="market-heading">
          <div>
            <h1>Meet people who <em>care about craft.</em></h1>
            <p className="auth-description">Discover independent professionals, explore their experience and find the right person for your next project.</p>
          </div>
          <Link className="button button-primary" href="/post-job/">Post a project →</Link>
        </div>
        <form className="job-search" onSubmit={search}>
          <input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={100}
            placeholder="Search by name, expertise or experience" aria-label="Search professionals" />
          <input className="country-filter" value={country} onChange={(event) => setCountry(event.target.value)}
            maxLength={2} placeholder="Country (e.g. NL)" aria-label="Filter by country code" />
          <select value={skill} onChange={(event) => setSkill(event.target.value)} aria-label="Filter by skill">
            <option value="">All skills</option>
            {skillCatalog.map((item) => <option value={item.slug} key={item.id}>{item.name}</option>)}
          </select>
          <button className="button button-primary" type="submit">Search</button>
        </form>
        {error && <p className="form-error" role="alert">{error}</p>}
        {loading ? <p className="empty-state">Finding independent professionals…</p>
          : professionals.length === 0 ? <div className="empty-state">
            No public freelancer profiles match this search yet. Try a broader search, or create a profile to be discovered.
          </div> : <div className="professionals-grid">
            {professionals.map((person) => (
              <article className="professional-card" key={person.id}>
                <div className="professional-avatar" aria-hidden="true">{person.display_name.trim().charAt(0).toUpperCase()}</div>
                <div className="professional-card-heading">
                  <div><h2><Link href={`/professional/?id=${encodeURIComponent(person.id)}`}>{person.display_name}</Link></h2><p>{person.headline || "Independent professional"}</p></div>
                  <span className="professional-rating" aria-label={`${person.review_count} reviews`}>
                    {person.review_count > 0 ? `★ ${Number(person.average_rating).toFixed(1)}` : "New"}
                  </span>
                </div>
                <p className="professional-bio">{person.bio || "This professional is building their public profile."}</p>
                <div className="professional-meta">
                  <span>{person.country_code || "Location not listed"}</span>
                  <span>{formatRate(person)}</span>
                </div>
                <small className="professional-reviews">{person.review_count} {person.review_count === 1 ? "review" : "reviews"} · <Link href={`/professional/?id=${encodeURIComponent(person.id)}`}>View profile →</Link></small>
              </article>
            ))}
          </div>}
        <div className="directory-footer">
          <span>Showing up to 20 public profiles per page</span>
          <button className="button button-secondary" disabled={loading || page >= 1000}
            onClick={() => { const next = page + 1; setPage(next); void load(query.trim(), country.trim().toUpperCase(), skill, next); }}>
            Load more →
          </button>
        </div>
      </section>
    </main>
  );
}
