"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

type FeeRow = {
  fee_id: string; contract_id: string; job_title: string; payer_name: string; side: "client" | "freelancer";
  fee_rate_basis_points: number; basis_amount_minor: number; fee_amount_minor: number; currency: string;
  fee_status: string; fee_created_at: string; quote_id: string | null; token_symbol: string | null;
  token_contract: string | null; token_decimals: number | null; token_amount_atomic: string | null;
  quote_status: string | null; quoted_at: string | null; quote_expires_at: string | null;
  payment_status: string | null; network: string | null; asset_code: string | null;
  intent_amount_atomic: string | null; destination_address: string | null; transaction_hash: string | null;
  chain_status: string | null; confirmations: number | null; transaction_observed_at: string | null;
};
const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "")).replace(/\/$/, "");
const statuses = ["", "due", "paid", "waived", "refunded"];
function date(value: string | null) { return value ? new Date(value).toLocaleString() : "Not available"; }
function money(amount: number, currency: string) { return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount / 100); }

export default function AdminFeesPage() {
  const [search, setSearch] = useState(""); const [query, setQuery] = useState("");
  const [status, setStatus] = useState(""); const [fees, setFees] = useState<FeeRow[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      if (!apiBaseUrl) { setError("The API URL is not configured in this static build."); setLoading(false); return; }
      setLoading(true); setError("");
      const params = new URLSearchParams({ search: query, limit: "50" }); if (status) params.set("status", status);
      try {
        const response = await fetch(apiBaseUrl + "/api/admin/fees?" + params.toString(), { credentials: "include" });
        const result = await response.json();
        if (!response.ok) {
          if (response.status === 401) throw new Error("Sign in with an administrator account to continue.");
          if (response.status === 403) throw new Error("Admin manager access is required for fee and payment records.");
          throw new Error(result?.error ?? "Could not load fee records.");
        }
        if (active) setFees(result.fees as FeeRow[]);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Could not load fee records.");
      } finally { if (active) setLoading(false); }
    }
    void load(); return () => { active = false; };
  }, [query, status]);
  function submitSearch(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setQuery(search.trim()); }
  return <main className="marketplace-page">
    <header className="profile-header">
      <Link className="wordmark" href="/">freelance<span>.</span></Link>
      <nav className="market-nav" aria-label="Admin navigation"><Link href="/admin/">Control centre</Link><Link href="/admin/users/">Members</Link><Link href="/admin/operations/">Marketplace oversight</Link><Link href="/">Marketplace</Link></nav>
    </header>
    <section className="market-content admin-moderation">
      <Link className="professional-back" href="/admin/">← Admin control centre</Link>
      <div className="admin-moderation-heading"><div><p className="eyebrow">Admin operations · Read only</p><h1>Fees and payments</h1>
        <p>Inspect both sides of the 3% service fee, accepted crypto quote snapshots, payment intents, and the latest observed TRON transaction. Every view is audited.</p>
      </div></div>
      <form className="job-search" onSubmit={submitSearch}>
        <input aria-label="Search fee records" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search job, payer, contract ID, or transaction hash" />
        <button className="button button-primary" type="submit">Search</button>
        <label className="admin-filter"><span>Fee status</span><select aria-label="Filter by fee status" value={status} onChange={(event) => setStatus(event.target.value)}>{statuses.map((value) => <option value={value} key={value}>{value || "All fee statuses"}</option>)}</select></label>
      </form>
      <p className="auth-description">Showing up to 50 records. A missing payment intent or transaction means it has not been recorded in the platform; it is not proof of an on-chain outcome.</p>
      {error && <div className="admin-alert" role="alert">{error}</div>}
      {loading ? <p className="empty-state">Loading fee and payment records…</p> : !error && fees.length === 0 ? <p className="empty-state">No matching fee records found.</p> :
        <div className="admin-report-list">{fees.map((fee) => <article className="admin-report-card" key={fee.fee_id}>
          <div className="admin-report-top"><div><span className="admin-status admin-status-reviewing">{fee.fee_status}</span><h2>{fee.job_title}</h2></div><time dateTime={fee.fee_created_at}>{date(fee.fee_created_at)}</time></div>
          <dl className="admin-report-meta"><div><dt>Payer</dt><dd>{fee.payer_name} · {fee.side}</dd></div><div><dt>Fee rate</dt><dd>{(fee.fee_rate_basis_points / 100).toFixed(2)}%</dd></div><div><dt>Fee basis</dt><dd>{money(fee.basis_amount_minor, fee.currency)}</dd></div><div><dt>Fee amount</dt><dd>{money(fee.fee_amount_minor, fee.currency)}</dd></div></dl>
          <p className="job-description">Contract ID: <code>{fee.contract_id}</code></p>
          <h3>Crypto quote</h3>
          {fee.quote_id === null ? <p className="job-description">No fee quote has been recorded.</p> : <>
            <p className="job-description">Quote: {fee.quote_status} · Asset: {fee.token_symbol} · Atomic amount: {fee.token_amount_atomic} · Token decimals: {fee.token_decimals}</p>
            <p className="job-description">Token contract: <code>{fee.token_contract}</code></p><p className="job-description">Quoted: {date(fee.quoted_at)} · Expires: {date(fee.quote_expires_at)}</p>
          </>}
          <h3>Payment verification</h3>
          <p className="job-description">Payment intent: {fee.payment_status ?? "Not created"} · Network: {fee.network ?? "Not available"} · Asset: {fee.asset_code ?? "Not available"}</p>
          <p className="job-description">Atomic amount: {fee.intent_amount_atomic ?? "Not available"} · Destination: <code>{fee.destination_address ?? "Not available"}</code></p>
          <p className="job-description">Latest transaction: {fee.chain_status ?? "Not observed"} · Confirmations: {fee.confirmations ?? "—"} · Observed: {date(fee.transaction_observed_at)}</p>
          <p className="job-description">Transaction hash: <code>{fee.transaction_hash ?? "Not available"}</code></p>
        </article>)}</div>}
      <p className="auth-description">This screen cannot settle, waive, refund, or manually mark fees as paid. Fee status changes must come from the separately authorised payment-verification workflow.</p>
    </section>
  </main>;
}
