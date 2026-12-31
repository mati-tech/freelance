"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Profile = {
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

type Skill = { id: string; name: string; slug: string };

type PortfolioItem = { id: string; title: string; description: string; project_url: string | null; sort_order: number; created_at: string };

type Review = {
  id: string;
  rating: number;
  comment: string | null;
  reviewer_name: string;
  created_at: string;
};

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL
  ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

function formatRate(profile: Profile) {
  if (profile.hourly_rate_minor === null || !profile.currency) return "Rate not listed";
  return `${(Number(profile.hourly_rate_minor) / 100).toLocaleString(undefined, {
    style: "currency", currency: profile.currency.trim(),
  })} / hr`;
}

export default function ProfessionalProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("other");
  const [reportDetails, setReportDetails] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportMessage, setReportMessage] = useState("");

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
      setError("This professional profile link is invalid.");
      setLoading(false);
      return;
    }
    const profileId = id;
    if (!apiBaseUrl) {
      setError("The API URL is not configured in this static build.");
      setLoading(false);
      return;
    }

    let active = true;
    async function load() {
      try {
        const response = await fetch(`${apiBaseUrl}/api/profiles/${encodeURIComponent(profileId)}`);
        const result = await response.json();
        if (!response.ok) throw new Error(response.status === 404
          ? "This profile is unavailable or is no longer public."
          : result?.error ?? "Could not load this profile.");
        const [reviewResponse, portfolioResponse, skillsResponse] = await Promise.all([
          fetch(`${apiBaseUrl}/api/profiles/${encodeURIComponent(profileId)}/reviews`),
          fetch(`${apiBaseUrl}/api/portfolio/public/${encodeURIComponent(profileId)}`),
          fetch(`${apiBaseUrl}/api/profiles/${encodeURIComponent(profileId)}/skills`),
        ]);
        const [reviewResult, portfolioResult, skillsResult] = await Promise.all([
          reviewResponse.json(), portfolioResponse.json(), skillsResponse.json(),
        ]);
        if (!reviewResponse.ok) throw new Error(reviewResult?.error ?? "Could not load reviews.");
        if (!portfolioResponse.ok) throw new Error(portfolioResult?.error ?? "Could not load portfolio.");
        if (!skillsResponse.ok) throw new Error(skillsResult?.error ?? "Could not load skills.");
        if (active) {
          setProfile(result.profile as Profile);
          setReviews(reviewResult.reviews as Review[]);
          setPortfolio(portfolioResult.items as PortfolioItem[]);
          setSkills(skillsResult.skills as Skill[]);
        }
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Could not load this profile.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function submitProfileReport() {
    if (!profile || !apiBaseUrl || reportSubmitting) return;
    setReportSubmitting(true);
    setReportMessage("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/reports`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "profile",
          targetId: profile.id,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 401) throw new Error("Please sign in before submitting a report.");
        if (response.status === 409) throw new Error("You already have an open report for this profile.");
        throw new Error(result?.error ?? "Could not submit this report.");
      }
      setReportMessage("Thank you. Your report has been sent to the moderation team.");
      setReportDetails("");
      setReportOpen(false);
    } catch (caught) {
      setReportMessage(caught instanceof Error ? caught.message : "Could not submit this report.");
    } finally {
      setReportSubmitting(false);
    }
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
      <section className="market-content professional-detail">
        <Link className="professional-back" href="/professionals/">← All professionals</Link>
        {loading ? <p className="empty-state">Loading professional profile…</p>
          : error ? <div className="empty-state" role="alert">{error}<p><Link href="/professionals/">Browse all professionals</Link></p></div>
          : profile ? <>
            <div className="professional-detail-card">
              <div className="professional-avatar professional-avatar-large" aria-hidden="true">
                {profile.display_name.trim().charAt(0).toUpperCase()}
              </div>
              <p className="eyebrow">Independent professional</p>
              <h1>{profile.display_name}</h1>
              <h2>{profile.headline || "Freelancer"}</h2>
              <div className="professional-detail-meta">
                <span>{profile.country_code || "Location not listed"}</span>
                {profile.timezone && <span>{profile.timezone}</span>}
                <span>{formatRate(profile)}</span>
              </div>
              <div className="professional-detail-rating">
                <strong>{profile.review_count ? `★ ${Number(profile.average_rating).toFixed(1)}` : "New"}</strong>
                <span>{profile.review_count} {profile.review_count === 1 ? "review" : "reviews"}</span>
              </div>
              <div className="professional-detail-bio">
                <h3>About</h3>
                <p>{profile.bio || "This professional has not added a biography yet."}</p>
              </div>
              <div className="professional-detail-actions">
                <Link className="button button-primary" href="/post-job/">Post a project</Link>
                <Link className="button button-secondary" href="/sign-in/">Sign in to get started</Link>
                <button className="button button-secondary" type="button" onClick={() => { setReportOpen((open) => !open); setReportMessage(""); }}>
                  Report profile
                </button>
              </div>
              {reportOpen && <div className="content-report-panel">
                <h3>Report this profile</h3>
                <p>Reports are private and reviewed by the marketplace moderation team.</p>
                <label htmlFor="profile-report-reason">Reason</label>
                <select id="profile-report-reason" value={reportReason} onChange={(event) => setReportReason(event.target.value)}>
                  <option value="spam">Spam</option>
                  <option value="scam">Scam or fraud</option>
                  <option value="harassment">Harassment</option>
                  <option value="inappropriate">Inappropriate content</option>
                  <option value="impersonation">Impersonation</option>
                  <option value="other">Other</option>
                </select>
                <label htmlFor="profile-report-details">Additional details (optional)</label>
                <textarea id="profile-report-details" maxLength={2000} rows={4} value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} placeholder="Tell us what happened." />
                <div className="content-report-actions">
                  <button className="button button-primary" type="button" disabled={reportSubmitting} onClick={() => void submitProfileReport()}>
                    {reportSubmitting ? "Sending…" : "Send report"}
                  </button>
                  <button className="button button-secondary" type="button" onClick={() => setReportOpen(false)}>Cancel</button>
                </div>
              </div>}
              {reportMessage && <p className="content-report-message" role="status">{reportMessage}</p>}
            </div>
            {skills.length > 0 && <section className="professional-skills">
              <p className="eyebrow">Expertise</p>
              <h2>Skills and services</h2>
              <div className="professional-skill-list">
                {skills.map((item) => <span className="professional-skill-chip" key={item.id}>{item.name}</span>)}
              </div>
            </section>}
            <section className="professional-portfolio">
              <div className="profile-reviews-heading">
                <div><p className="eyebrow">Selected work</p><h2>Portfolio</h2></div>
                <strong>{portfolio.length} <span>projects</span></strong>
              </div>
              {portfolio.length ? <div className="portfolio-grid">
                {portfolio.map((item) => <article className="portfolio-card" key={item.id}>
                  <span className="portfolio-index">PROJECT {String(item.sort_order + 1).padStart(2, "0")}</span>
                  <h3>{item.title}</h3>
                  {item.description && <p>{item.description}</p>}
                  {item.project_url && <a href={item.project_url} target="_blank" rel="noopener noreferrer">View project ↗</a>}
                </article>)}
              </div> : <div className="empty-state">This professional has not added portfolio projects yet.</div>}
            </section>
            <section className="profile-reviews">
              <div className="profile-reviews-heading">
                <div><p className="eyebrow">Client experiences</p><h2>Reviews</h2></div>
                <strong>{profile.review_count} <span>total</span></strong>
              </div>
              {reviews.length ? <div className="profile-review-list">
                {reviews.map((review) => (
                  <article className="profile-review" key={review.id}>
                    <div className="profile-review-top">
                      <strong>{review.reviewer_name || "Verified marketplace member"}</strong>
                      <span aria-label={`${review.rating} out of 5 stars`}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</span>
                    </div>
                    {review.comment && <p>{review.comment}</p>}
                    <small>{new Date(review.created_at).toLocaleDateString()}</small>
                  </article>
                ))}
              </div> : <div className="empty-state">No written reviews yet. Completed projects can build this professional’s reputation.</div>}
            </section>
          </> : null}
      </section>
    </main>
  );
}
