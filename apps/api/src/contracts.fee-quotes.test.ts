import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import type { Auth } from "./request-context.js";
import { createContractRoutes } from "./contracts.js";

const userId = "20000000-0000-4000-8000-000000000001";
const contractId = "30000000-0000-4000-8000-000000000001";
const quoteId = "40000000-0000-4000-8000-000000000001";

function setup(options: { visible?: boolean } = {}) {
  const calls: string[] = [];
  const quote = {
    id: quoteId,
    contract_id: contractId,
    payer_profile_id: "10000000-0000-4000-8000-000000000001",
    side: "client",
    contract_amount_minor: "120000",
    fee_base_minor: "120000",
    fee_rate_basis_points: 300,
    fiat_fee_minor: "3600",
    currency: "EUR",
    fiat_decimals: 2,
    token_symbol: "TESTUSDT",
    token_contract: "TTestTokenContractAddress",
    token_decimals: 6,
    rate_numerator: "11",
    rate_denominator: "10",
    rate_source: "test-fixture",
    rate_observed_at: "2026-12-31T10:00:00.000Z",
    token_amount_atomic: "39600000",
    fiat_rounding: "half_up",
    token_rounding: "up",
    quoted_at: "2026-12-31T10:01:00.000Z",
    expires_at: "2026-12-31T10:16:00.000Z",
    status: "accepted",
    accepted_at: "2026-12-31T10:02:00.000Z",
  };
  const query = vi.fn(async (sql: string) => {
    calls.push(sql);
    if (sql.includes("SELECT id FROM fee_quotes")) {
      return { rows: options.visible === false ? [] : [{ id: quoteId }] };
    }
    if (sql.includes("app_accept_fee_quote")) return { rows: [quote] };
    if (sql.includes("FROM fee_quotes")) return { rows: [quote] };
    return { rows: [] };
  });
  const client = { query, release: vi.fn() };
  const pool = { connect: vi.fn(async () => client) } as unknown as Pool;
  const auth = {
    api: {
      getSession: vi.fn(async () => ({ user: { id: userId } })),
    },
  } as unknown as Auth;
  return { routes: createContractRoutes(pool, auth), calls, query };
}

describe("contract fee quote routes", () => {
  it("returns only fee quotes visible to the authenticated payer", async () => {
    const { routes } = setup();
    const response = await routes.request(`/${contractId}/fee-quotes`);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      feeQuotes: [{ id: quoteId, side: "client", status: "accepted" }],
    });
  });

  it("accepts a quote only after checking that it belongs to this contract and payer", async () => {
    const { routes, calls } = setup();
    const response = await routes.request(`/${contractId}/fee-quotes/${quoteId}/accept`, {
      method: "POST",
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      feeQuote: { id: quoteId, status: "accepted" },
    });
    expect(calls.some((sql) => sql.includes("app_accept_fee_quote"))).toBe(true);
  });

  it("does not call the acceptance function for a quote outside the payer's scope", async () => {
    const { routes, calls } = setup({ visible: false });
    const response = await routes.request(`/${contractId}/fee-quotes/${quoteId}/accept`, {
      method: "POST",
    });
    expect(response.status).toBe(404);
    expect(calls.some((sql) => sql.includes("app_accept_fee_quote"))).toBe(false);
  });

  it("validates contract and quote identifiers", async () => {
    const { routes } = setup();
    const badContract = await routes.request("/not-a-uuid/fee-quotes");
    const badQuote = await routes.request(`/${contractId}/fee-quotes/not-a-uuid/accept`, {
      method: "POST",
    });
    expect(badContract.status).toBe(400);
    expect(badQuote.status).toBe(400);
  });
});
