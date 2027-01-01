"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

type Skill = { id: string; name: string; slug: string; is_active: boolean; created_at: string; updated_at: string };
const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

export default function AdminSkillsPage() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState("");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!apiBaseUrl) { setError("The API URL is not configured in this static build."); setLoading(false); return; }
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ search: query, limit: "100" });
      if (active) params.set("active", active);
      const response = await fetch(apiBaseUrl + "/api/admin/skills?" + params, { credentials: "include" });
      const result = await response.json();
      if (!response.ok) throw new Error(response.status === 401 ? "Sign in with an administrator account." : response.status === 403 ? "Admin manager access is required to manage the catalog." : result.error ?? "Could not load skills.");
      setSkills(result.skills as Skill[]);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not load skills."); }
    finally { setLoading(false); }
  }, [query, active]);

  useEffect(() => { void load(); }, [load]);
  function beginEdit(skill: Skill) { setEditing(skill.id); setName(skill.name); setSlug(skill.slug); }
  function resetForm() { setEditing(null); setName(""); setSlug(""); }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    const current = skills.find((item) => item.id === editing);
    const body = { name: name.trim(), slug: slug.trim(), active: current?.is_active ?? true };
    try {
      const response = await fetch(apiBaseUrl + (editing ? "/api/admin/skills/" + editing : "/api/admin/skills"), {
        method: editing ? "PATCH" : "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error === "skill_already_exists" ? "A skill with this name or slug already exists." : result.error ?? "Could not save skill.");
      setNotice(editing ? "Skill updated and audit event recorded." : "Skill added and audit event recorded.");
      resetForm(); await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not save skill."); }
    finally { setBusy(false); }
  }

  async function setSkillActive(skill: Skill, isActive: boolean) {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(apiBaseUrl + "/api/admin/skills/" + skill.id, {
        method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: skill.name, slug: skill.slug, active: isActive }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not update skill.");
      setNotice(isActive ? "Skill reactivated." : "Skill deactivated; historical profile links are preserved.");
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not update skill."); }
    finally { setBusy(false); }
  }

  return <main className="marketplace-page">
    <header className="profile-header">
      <Link className="wordmark" href="/">freelance<span>.</span></Link>
      <nav className="market-nav" aria-label="Admin navigation"><Link href="/admin/">Control centre</Link><Link href="/admin/users/">Members</Link><Link href="/admin/operations/">Marketplace oversight</Link><Link href="/admin/fees/">Fees and payments</Link><Link href="/">Marketplace</Link></nav>
    </header>
    <section className="market-content admin-moderation">
      <Link className="professional-back" href="/admin/">← Admin control centre</Link>
      <div className="admin-moderation-heading"><div><p className="eyebrow">Admin settings · Catalog</p><h1>Professional skills</h1><p>Keep marketplace expertise filters consistent. Changes are audited; obsolete skills are deactivated, not deleted.</p></div></div>
      <form className="job-search" onSubmit={(event) => { event.preventDefault(); setQuery(search.trim()); }}>
        <input aria-label="Search skills" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search skill name or slug" />
        <button className="button button-primary" type="submit">Search</button>
        <label className="admin-filter"><span>Status</span><select value={active} onChange={(event) => setActive(event.target.value)}><option value="">All skills</option><option value="true">Active</option><option value="false">Inactive</option></select></label>
      </form>
      <article className="admin-report-card">
        <h2>{editing ? "Edit skill" : "Add a skill"}</h2>
        <form onSubmit={(event) => void save(event)}>
          <label className="admin-note-label" htmlFor="skill-name">Display name</label>
          <input id="skill-name" value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={64} required />
          <label className="admin-note-label" htmlFor="skill-slug">URL slug</label>
          <input id="skill-slug" value={slug} onChange={(event) => setSlug(event.target.value)} pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={72} required />
          <div className="admin-report-actions"><button className="button button-primary" disabled={busy} type="submit">{busy ? "Saving…" : editing ? "Save changes" : "Add skill"}</button>{editing && <button className="button button-secondary" type="button" disabled={busy} onClick={resetForm}>Cancel edit</button>}</div>
        </form>
      </article>
      {error && <div className="admin-alert" role="alert">{error}</div>}
      {notice && <div className="admin-notice" role="status">{notice}</div>}
      {loading ? <p className="empty-state">Loading skill catalog…</p> : skills.length === 0 ? <p className="empty-state">No matching skills.</p> :
        <div className="admin-report-list">{skills.map((skill) => <article className="admin-report-card" key={skill.id}>
          <div className="admin-report-top"><div><span className={skill.is_active ? "admin-status admin-status-resolved" : "admin-status admin-status-dismissed"}>{skill.is_active ? "Active" : "Inactive"}</span><h2>{skill.name}</h2></div><time dateTime={skill.updated_at}>Updated {new Date(skill.updated_at).toLocaleDateString()}</time></div>
          <p className="job-description">Slug: <code>{skill.slug}</code></p>
          <div className="admin-report-actions"><button className="button button-secondary" disabled={busy} onClick={() => beginEdit(skill)}>Edit</button><button className={skill.is_active ? "button button-secondary" : "button button-primary"} disabled={busy} onClick={() => void setSkillActive(skill, !skill.is_active)}>{skill.is_active ? "Deactivate" : "Reactivate"}</button></div>
        </article>)}</div>}
      <p className="auth-description">Inactive skills are hidden from public discovery and new profile selections. Existing profile associations remain stored, and this screen cannot delete catalog records or alter payment settings.</p>
    </section>
  </main>;
}
