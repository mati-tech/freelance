import { describe, expect, it } from "vitest";
import { buildFeeQuote, type FeeQuoteInput } from "./fee-quotes.js";

const input: FeeQuoteInput = {
  quoteId: "11111111-1111-4111-8111-111111111111",
  contractId: "22222222-2222-4222-8222-222222222222",
  side: "client",
  contractAmountMinor: "100000",
  feeBaseMinor: "100000",
  currency: "EUR",
  fiatDecimals: 2,
  feeRateBasisPoints: 300,
  fiatRounding: "half_up",
  token: {
    symbol: "USDT",
    contractAddress: "TTestTokenContractAddress",
    decimals: 6,
  },
  exchangeRate: {
    rate: { numerator: "11", denominator: "10" },
    source: "approved-provider-id",
    observedAt: "2026-12-31T10:00:00.000Z",
  },
  quotedAt: "2026-12-31T10:01:00.000Z",
  expiresAt: "2026-12-31T10:16:00.000Z",
};

describe("explicit fiat-to-stablecoin fee quotes", () => {
  it("creates an itemized quote with fiat and token atomic amounts", () => {
    expect(buildFeeQuote(input, "up")).toEqual({
      quoteId: input.quoteId,
      contractId: input.contractId,
      side: "client",
      contractAmountMinor: "100000",
      feeBaseMinor: "100000",
      currency: "EUR",
      fiatDecimals: 2,
      feeRateBasisPoints: 300,
      fiatFeeMinor: "3000",
      fiatRounding: "half_up",
      token: input.token,
      exchangeRate: {
        numerator: "11",
        denominator: "10",
        direction: "token_major_per_fiat_major",
        source: "approved-provider-id",
        observedAt: input.exchangeRate.observedAt,
      },
      tokenAmountAtomic: "33000000",
      tokenRounding: "up",
      quotedAt: input.quotedAt,
      expiresAt: input.expiresAt,
    });
  });

  it("keeps the fee base, fee rate, rounding and token choice explicit", () => {
    const quote = buildFeeQuote({
      ...input,
      side: "freelancer",
      feeBaseMinor: "50000",
      feeRateBasisPoints: 300,
      fiatRounding: "down",
    }, "down");
    expect(quote.side).toBe("freelancer");
    expect(quote.feeBaseMinor).toBe("50000");
    expect(quote.fiatFeeMinor).toBe("1500");
    expect(quote.fiatRounding).toBe("down");
    expect(quote.tokenRounding).toBe("down");
  });

  it("rejects malformed identities, amounts, currency and token metadata", () => {
    expect(() => buildFeeQuote({ ...input, quoteId: "not-a-uuid" }, "up"))
      .toThrow("invalid_fee_quote_identity");
    expect(() => buildFeeQuote({ ...input, feeBaseMinor: "0" }, "up"))
      .toThrow("invalid_fee_base");
    expect(() => buildFeeQuote({ ...input, feeBaseMinor: "100001" }, "up"))
      .toThrow("fee_base_exceeds_contract_amount");
    expect(() => buildFeeQuote({ ...input, currency: "EURO" }, "up"))
      .toThrow("invalid_fiat_currency");
    expect(() => buildFeeQuote({ ...input, token: { ...input.token, decimals: 37 } }, "up"))
      .toThrow("invalid_fee_token");
  });

  it("rejects invalid quote windows and future exchange rates", () => {
    expect(() => buildFeeQuote({
      ...input,
      expiresAt: input.quotedAt,
    }, "up")).toThrow("fee_quote_expiry_must_follow_quote");
    expect(() => buildFeeQuote({
      ...input,
      exchangeRate: { ...input.exchangeRate, observedAt: "2026-12-31T10:02:00.000Z" },
    }, "up")).toThrow("exchange_rate_from_future");
    expect(() => buildFeeQuote({ ...input, quotedAt: "not-a-date" }, "up"))
      .toThrow("invalid_quote_timestamp");
  });

  it("rejects a fiat fee that rounds below one minor unit", () => {
    expect(() => buildFeeQuote({
      ...input,
      feeBaseMinor: "1",
      fiatRounding: "down",
    }, "down")).toThrow("invalid_fiat_fee");
  });
});
