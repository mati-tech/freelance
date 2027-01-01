"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type UserRow = {
  user_id: string; email: string; name: string; profile_id: string | null;
  display_name: string | null; profile_kind: string | null; visibility: string | null;
  admin_role: "moderator" | "admin" | "super_admin" | null;
  suspended: boolean; suspension_reason: string | null; joined_at: string;
};
type Access = { is_admin_manager: boolean; is_super_admin: boolean };
const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [access, setAccess] = useState<Access | null>(null);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!apiBaseUrl) { setError("The API URL is not configured in this static build."); setLoading(false); return; }
    setLoading(true); setError("");
    try {
      const [accessResponse, usersResponse] = await Promise.all([
        fetch(`${apiBaseUrl}/api/admin/access`, { credentials: "include" }),
        fetch(`${apiBaseUrl}/api/admin/users?search=${encodeURIComponent(query)}&limit=50`, { credentials: "include" }),
      ]);
      const accessData = await accessResponse.json();
      const usersData = await usersResponse.json();
      if (!accessResponse.ok || !usersResponse.ok) {
        const status = !accessResponse.ok ? accessResponse.status : usersResponse.status;
        throw new Error(status === 401 ? "Sign in with an administrator account." : status === 403 ? "Admin manager access is required to manage accounts." : "Could not load member accounts.");
      }
      setAccess(accessData as Access); setUsers(usersData.users as UserRow[]);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not load member accounts."); }
    finally { setLoading(false); }
  }, [query]);

  useEffect(() => { void load(); }, [load]);

  async function changeSuspension(user: UserRow) {
    if (busy) return;
    const suspended = !user.suspended;
    if (suspended && !reasons[user.user_id]?.trim()) { setError("Add a reason before suspending an account."); return; }
    setBusy(user.user_id); setError(""); setNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/admin/users/${user.user_id}/suspension`, {
        method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ suspended, reason: reasons[user.user_id] ?? "" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error === "forbidden" ? "Your admin tier cannot perform this action." : result.error ?? "Could not update account.");
      setNotice(suspended ? "Account suspended. Access to marketplace operations is blocked." : "Account reactivated.");
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not update account."); }
    finally { setBusy(""); }
  }

  async function changeRole(user: UserRow, role: string) {
    if (!access?.is_super_admin || busy) return;
    setBusy(user.user_id); setError(""); setNotice("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/admin/users/${user.user_id}/role`, {
        method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: role || null }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error === "forbidden" ? "Only a super administrator can change admin roles." : result.error ?? "Could not change role.");
      setNotice("Administrator permissions updated and audited.");
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not change role."); }
    finally { setBusy(""); }
  }

  return <main className="marketplace-page">
    <header className="profile-header">
      <Link className="wordmark" href="/">freelance<span>.</span></Link>
      <nav className="market-nav" aria-label="Admin navigation"><Link href="/admin/">Control centre</Link><Link href="/admin/operations/">Operations</Link><Link href="/admin/reports/">Moderation</Link><Link href="/">Marketplace</Link></nav>
    </header>
    <section className="market-content admin-moderation">
      <Link className="professional-back" href="/admin/">← Admin control centre</Link>
      <div className="admin-moderation-heading"><div><p className="eyebrow">Admin operations</p><h1>Member accounts</h1><p>Search members, review account status, and apply audited access controls.</p></div></div>
      <form className="job-search" onSubmit={(event) => { event.preventDefault(); setQuery(search.trim()); }}>
        <input aria-label="Search members" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, profile, or email" />
        <button className="button button-primary" type="submit">Search members</button>
      </form>
      {error && <div className="admin-alert" role="alert">{error}</div>}
      {notice && <div className="admin-notice" role="status">{notice}</div>}
      {access?.is_super_admin && <p className="auth-description">Super Admin access: you can assign Moderator, Admin, and Super Admin roles. Role changes are audited.</p>}
      {loading ? <p className="empty-state">Loading member accounts…</p> : users.length === 0 ? <p className="empty-state">No matching members found.</p> :
        <div className="admin-report-list">{users.map((user) => <article className="admin-report-card" key={user.user_id}>
          <div className="admin-report-top"><div><span className={user.suspended ? "admin-status admin-status-dismissed" : "admin-status admin-status-resolved"}>{user.suspended ? "Suspended" : "Active"}</span><h2>{user.display_name || user.name || "Member"}</h2></div><time dateTime={user.joined_at}>Joined {new Date(user.joined_at).toLocaleDateString()}</time></div>
          <dl className="admin-report-meta"><div><dt>Email</dt><dd>{user.email}</dd></div><div><dt>Profile type</dt><dd>{user.profile_kind ?? "No profile"}</dd></div><div><dt>Visibility</dt><dd>{user.visibility ?? "—"}</dd></div></dl>
          <p className="job-description">User ID: <code>{user.user_id}</code></p>
          {user.suspended && user.suspension_reason && <p className="admin-report-existing-note"><strong>Suspension reason:</strong> {user.suspension_reason}</p>}
          <label className="admin-note-label" htmlFor={`reason-${user.user_id}`}>Reason for suspension</label>
          <textarea id={`reason-${user.user_id}`} rows={2} maxLength={500} value={reasons[user.user_id] ?? ""} onChange={(event) => setReasons((current) => ({ ...current, [user.user_id]: event.target.value }))} placeholder="Required when suspending an account." />
          <div className="admin-report-actions">
            <button className={user.suspended ? "button button-secondary" : "button button-primary"} disabled={Boolean(busy)} onClick={() => void changeSuspension(user)}>{busy === user.user_id ? "Saving…" : user.suspended ? "Reactivate account" : "Suspend account"}</button>
            {access?.is_super_admin && <label className="admin-filter"><span>Admin role</span><select disabled={Boolean(busy)} value={user.admin_role ?? ""} onChange={(event) => void changeRole(user, event.target.value)}><option value="">No admin access</option><option value="moderator">Moderator</option><option value="admin">Admin</option><option value="super_admin">Super Admin</option></select></label>}
          </div>
        </article>)}</div>}
    </section>
  </main>;
}
