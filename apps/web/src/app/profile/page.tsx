"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

type Skill = { id: string; name: string; slug: string };

type PortfolioItem = { id: string; title: string; description: string; project_url: string | null; sort_order: number; created_at: string };

type Review = { id: string; rating: number; comment: string | null; created_at: string; reviewer_name: string | null };

type Profile = {
  id: string;
  kind: "client" | "freelancer" | "both";
  visibility: "public" | "private";
  display_name: string;
  headline: string | null;
  bio: string | null;
  country_code: string | null;
  timezone: string | null;
  hourly_rate_minor: string | null;
  currency: string | null;
};

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL
  ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);
  const [skillCatalog, setSkillCatalog] = useState<Skill[]>([]);
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);
  const [skillsBusy, setSkillsBusy] = useState(false);
  const [skillsNotice, setSkillsNotice] = useState("");
  const [skillsError, setSkillsError] = useState("");
  const [portfolioError, setPortfolioError] = useState("");
  const [portfolioNotice, setPortfolioNotice] = useState("");
  const [portfolioBusy, setPortfolioBusy] = useState(false);
  const [needsProfile, setNeedsProfile] = useState(false);
  const [kind, setKind] = useState<Profile["kind"]>("freelancer");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!apiBaseUrl) {
        setError("The API URL is not configured in this static build.");
        setLoading(false);
        return;
      }
      try {
        const sessionResponse = await fetch(`${apiBaseUrl}/api/auth/get-session`, { credentials: "include" });
        const session: unknown = await sessionResponse.json().catch(() => null);
        const hasUser = typeof session === "object" && session !== null
          && "user" in session && Boolean(session.user);
        if (!sessionResponse.ok || !hasUser) {
          router.replace("/sign-in/");
          return;
        }
        const response = await fetch(`${apiBaseUrl}/api/profiles/me`, { credentials: "include" });
        if (response.status === 404) {
          if (active) setNeedsProfile(true);
          return;
        }
        const result = await response.json();
        if (!response.ok) throw new Error(result?.error ?? "Could not load profile");
        if (active) {
          const loadedProfile = result.profile as Profile;
          setProfile(loadedProfile);
          const reviewsResponse = await fetch(`${apiBaseUrl}/api/profiles/${loadedProfile.id}/reviews`);
          if (reviewsResponse.ok) {
            const reviewsResult = await reviewsResponse.json();
            if (active) setReviews(reviewsResult.reviews as Review[]);
          }
          const portfolioResponse = await fetch(`${apiBaseUrl}/api/portfolio/me`, { credentials: "include" });
          if (portfolioResponse.ok) {
            const portfolioResult = await portfolioResponse.json();
            if (active) setPortfolio(portfolioResult.items as PortfolioItem[]);
          }
          const [catalogResponse, selectedResponse] = await Promise.all([
            fetch(`${apiBaseUrl}/api/profiles/skills`),
            fetch(`${apiBaseUrl}/api/profiles/me/skills`, { credentials: "include" }),
          ]);
          if (catalogResponse.ok && selectedResponse.ok) {
            const [catalogResult, selectedResult] = await Promise.all([catalogResponse.json(), selectedResponse.json()]);
            if (active) {
              setSkillCatalog(catalogResult.skills as Skill[]);
              setSelectedSkillIds((selectedResult.skills as Skill[]).map((item) => item.id));
            }
          }
        }
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Could not load profile");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  async function createProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/profiles`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, displayName }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error ?? "Could not create profile");
      setProfile(result.profile as Profile);
      setNeedsProfile(false);
      setNotice("Your profile has been created.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create profile");
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const rate = String(form.get("hourlyRate") ?? "").trim();
    const currency = String(form.get("currency") ?? "").trim().toUpperCase();
    if (Boolean(rate) !== Boolean(currency)) {
      setError("Enter both an hourly rate and its currency, or leave both blank.");
      return;
    }
    const payload = {
      displayName: String(form.get("displayName") ?? "").trim(),
      headline: String(form.get("headline") ?? "").trim() || null,
      bio: String(form.get("bio") ?? "").trim() || null,
      countryCode: String(form.get("countryCode") ?? "").trim().toUpperCase() || null,
      timezone: String(form.get("timezone") ?? "").trim() || null,
      hourlyRateMinor: rate ? Math.round(Number(rate) * 100) : null,
      currency: currency || null,
      visibility: String(form.get("visibility") ?? "public"),
    };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/profiles/me`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error ?? "Could not save profile");
      setProfile(result.profile as Profile);
      setNotice("Your changes have been saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save profile");
    } finally {
      setBusy(false);
    }
  }

  async function savePortfolioItem(event: FormEvent<HTMLFormElement>, itemId?: string) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = {
      title: String(form.get("title") ?? "").trim(),
      description: String(form.get("description") ?? "").trim(),
      projectUrl: String(form.get("projectUrl") ?? "").trim() || null,
      sortOrder: Number(form.get("sortOrder") ?? 0),
    };
    setPortfolioBusy(true); setPortfolioError(""); setPortfolioNotice("");
    try {
      const response = await fetch(itemId
        ? `${apiBaseUrl}/api/portfolio/me/${encodeURIComponent(itemId)}`
        : `${apiBaseUrl}/api/portfolio/me`, {
        method: itemId ? "PATCH" : "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error ?? "Could not save project.");
      if (itemId) setPortfolio((items) => items.map((item) => item.id === itemId ? result.item as PortfolioItem : item));
      else { setPortfolio((items) => [...items, result.item as PortfolioItem]); formElement.reset(); }
      setPortfolioNotice(itemId ? "Portfolio project updated." : "Portfolio project added.");
    } catch (caught) { setPortfolioError(caught instanceof Error ? caught.message : "Could not save project."); }
    finally { setPortfolioBusy(false); }
  }

  async function deletePortfolioItem(itemId: string) {
    if (portfolioBusy || !window.confirm("Delete this portfolio project?")) return;
    setPortfolioBusy(true); setPortfolioError(""); setPortfolioNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/portfolio/me/${encodeURIComponent(itemId)}`, { method: "DELETE", credentials: "include" });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error ?? "Could not delete project.");
      setPortfolio((items) => items.filter((item) => item.id !== itemId));
      setPortfolioNotice("Portfolio project deleted.");
    } catch (caught) { setPortfolioError(caught instanceof Error ? caught.message : "Could not delete project."); }
    finally { setPortfolioBusy(false); }
  }

  async function saveSkills() {
    if (skillsBusy) return;
    setSkillsBusy(true); setSkillsError(""); setSkillsNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/profiles/me/skills`, {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skillIds: selectedSkillIds }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error ?? "Could not save your skills.");
      setSelectedSkillIds((result.skills as Skill[]).map((item) => item.id));
      setSkillsNotice("Your skills have been updated.");
    } catch (caught) { setSkillsError(caught instanceof Error ? caught.message : "Could not save your skills."); }
    finally { setSkillsBusy(false); }
  }

  async function signOut() {
    await fetch(`${apiBaseUrl}/api/auth/sign-out`, {
      method: "POST",
      credentials: "include",
    });
    router.push("/");
  }

  if (loading) return <main className="simple-page"><p>Loading your profile…</p></main>;

  return (
    <main className="profile-page">
      <header className="profile-header">
        <Link className="wordmark" href="/">freelance<span>.</span></Link>
        <nav className="market-nav"><Link href="/jobs/">Find work</Link><Link href="/post-job/">Post a job</Link><Link href="/my-jobs/">My jobs</Link><Link href="/my-proposals/">My proposals</Link><Link href="/my-contracts/">My contracts</Link><button className="text-button" onClick={signOut}>Sign out</button></nav>
      </header>
      <section className="profile-content">
        <p className="eyebrow">Your workspace</p>
        <h1>Build your <em>profile.</em></h1>
        <p className="auth-description">Your profile helps clients and independent professionals understand how you work.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="form-notice" role="status">{notice}</p>}
        {needsProfile && (
          <form className="profile-form" onSubmit={createProfile}>
            <h2>Start with the basics</h2>
            <label className="form-field">
              <span>How will you use Freelance?</span>
              <select value={kind} onChange={(event) => setKind(event.target.value as Profile["kind"])}>
                <option value="freelancer">I offer services</option>
                <option value="client">I hire professionals</option>
                <option value="both">Both</option>
              </select>
            </label>
            <label className="form-field">
              <span>Display name</span>
              <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={2} maxLength={80} required />
            </label>
            <button className="button button-primary" disabled={busy}>{busy ? "Creating…" : "Create profile →"}</button>
          </form>
        )}
        {profile && (
          <form className="profile-form" onSubmit={saveProfile}>
            <div className="profile-meta"><span>{profile.kind}</span><span>Profile ID · {profile.id.slice(0, 8)}</span></div>
            <label className="form-field">
              <span>Display name</span>
              <input name="displayName" defaultValue={profile.display_name} minLength={2} maxLength={80} required />
            </label>
            <label className="form-field">
              <span>Professional headline</span>
              <input name="headline" defaultValue={profile.headline ?? ""} maxLength={140} placeholder="What do you do best?" />
            </label>
            <label className="form-field">
              <span>About you</span>
              <textarea name="bio" defaultValue={profile.bio ?? ""} rows={5} maxLength={5000} placeholder="Describe your experience and the work you enjoy." />
            </label>
            <div className="profile-fields">
              <label className="form-field"><span>Country code</span><input name="countryCode" defaultValue={profile.country_code ?? ""} maxLength={2} placeholder="NL" /></label>
              <label className="form-field"><span>Time zone</span><input name="timezone" defaultValue={profile.timezone ?? ""} maxLength={64} placeholder="Europe/Amsterdam" /></label>
              <label className="form-field"><span>Hourly rate</span><input name="hourlyRate" type="number" min="0" step="0.01" defaultValue={profile.hourly_rate_minor ? (Number(profile.hourly_rate_minor) / 100).toFixed(2) : ""} /></label>
              <label className="form-field"><span>Currency</span><input name="currency" defaultValue={profile.currency ?? ""} maxLength={3} placeholder="EUR" /></label>
            </div>
            <label className="form-field">
              <span>Profile visibility</span>
              <select name="visibility" defaultValue={profile.visibility}>
                <option value="public">Public</option>
                <option value="private">Private</option>
              </select>
            </label>
            <button className="button button-primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save changes →"}</button>
          </form>
        )}
        {profile && (profile.kind === "freelancer" || profile.kind === "both") && (
          <section className="profile-skills-manager">
            <div className="profile-reviews-heading">
              <div><p className="eyebrow">Help clients find you</p><h2>Your skills</h2></div>
              <strong>{selectedSkillIds.length}<span> / 20</span></strong>
            </div>
            <p className="auth-description">Choose up to 20 skills that best describe the work you offer. Selected skills appear on your public profile and help clients filter the directory.</p>
            {skillsError && <p className="form-error" role="alert">{skillsError}</p>}
            {skillsNotice && <p className="form-notice" role="status">{skillsNotice}</p>}
            <div className="profile-skill-options">
              {skillCatalog.map((item) => <label className="profile-skill-option" key={item.id}>
                <input type="checkbox" checked={selectedSkillIds.includes(item.id)} disabled={!selectedSkillIds.includes(item.id) && selectedSkillIds.length >= 20}
                  onChange={(event) => setSelectedSkillIds((current) => event.target.checked
                    ? [...current, item.id] : current.filter((id) => id !== item.id))} />
                <span>{item.name}</span>
              </label>)}
            </div>
            <button className="button button-primary" type="button" disabled={skillsBusy} onClick={() => void saveSkills()}>
              {skillsBusy ? "Saving…" : "Save skills →"}
            </button>
          </section>
        )}
        {profile && (profile.kind === "freelancer" || profile.kind === "both") && (
          <section className="portfolio-manager">
            <div className="profile-reviews-heading">
              <div><p className="eyebrow">Showcase your experience</p><h2>Portfolio projects</h2></div>
              <strong>{portfolio.length}<span> / 12</span></strong>
            </div>
            <p className="auth-description">Add up to 12 selected projects. They appear on your public profile when your profile visibility is public.</p>
            {portfolioError && <p className="form-error" role="alert">{portfolioError}</p>}
            {portfolioNotice && <p className="form-notice" role="status">{portfolioNotice}</p>}
            {portfolio.map((item) => <form className="portfolio-edit-card" key={item.id} onSubmit={(event) => void savePortfolioItem(event, item.id)}>
              <label className="form-field"><span>Project title</span><input name="title" defaultValue={item.title} minLength={2} maxLength={100} required /></label>
              <label className="form-field"><span>Description</span><textarea name="description" defaultValue={item.description} rows={3} maxLength={1200} /></label>
              <label className="form-field"><span>Project link (HTTPS)</span><input name="projectUrl" type="url" defaultValue={item.project_url ?? ""} placeholder="https://example.com/project" /></label>
              <label className="form-field"><span>Display order</span><input name="sortOrder" type="number" min="0" max="100" defaultValue={item.sort_order} /></label>
              <div className="portfolio-edit-actions">
                <button className="button button-primary" disabled={portfolioBusy}>{portfolioBusy ? "Saving…" : "Save project"}</button>
                <button className="button button-secondary" type="button" disabled={portfolioBusy} onClick={() => void deletePortfolioItem(item.id)}>Delete</button>
              </div>
            </form>)}
            {portfolio.length < 12 && <form className="portfolio-edit-card" onSubmit={(event) => void savePortfolioItem(event)}>
              <h3>Add a project</h3>
              <label className="form-field"><span>Project title</span><input name="title" minLength={2} maxLength={100} required placeholder="e.g. Brand identity redesign" /></label>
              <label className="form-field"><span>Description</span><textarea name="description" rows={3} maxLength={1200} placeholder="What did you create and what was your contribution?" /></label>
              <label className="form-field"><span>Project link (HTTPS, optional)</span><input name="projectUrl" type="url" placeholder="https://example.com/project" /></label>
              <label className="form-field"><span>Display order</span><input name="sortOrder" type="number" min="0" max="100" defaultValue="0" /></label>
              <button className="button button-primary" disabled={portfolioBusy}>{portfolioBusy ? "Adding…" : "Add to portfolio →"}</button>
            </form>}
          </section>
        )}
        {profile && (
          <section className="profile-reviews">
            <div className="profile-reviews-heading">
              <div><p className="eyebrow">Your reputation</p><h2>Client and freelancer reviews</h2></div>
              <strong>{reviews.length ? (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1) : "—"} <span>({reviews.length})</span></strong>
            </div>
            {reviews.length === 0 ? <p className="empty-state">Completed contracts will unlock public reviews here.</p>
              : <div className="profile-review-list">{reviews.map((review) => <article className="profile-review" key={review.id}>
                  <div className="profile-review-top"><strong>{review.reviewer_name ?? "Freelance member"}</strong><span>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</span></div>
                  {review.comment && <p>{review.comment}</p>}
                  <small>{new Date(review.created_at).toLocaleDateString()}</small>
                </article>)}</div>}
          </section>
        )}
      </section>
    </main>
  );
}
