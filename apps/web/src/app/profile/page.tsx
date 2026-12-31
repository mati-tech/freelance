"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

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
