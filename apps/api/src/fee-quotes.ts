import {
  calculateFeeMinor,
  convertFiatMinorToTokenAtomic,
  type PositiveRational,
  type RoundingMode,
} from "./fee-math.js";

export type FeeSide = "client" | "freelancer";

export type FeeQuoteInput = {
  quoteId: string;
  contractId: string;
  side: FeeSide;
  contractAmountMinor: string;
  feeBaseMinor: string;
  currency: string;
  fiatDecimals: number;
  feeRateBasisPoints: number;
  fiatRounding: RoundingMode;
  token: {
    symbol: string;
    contractAddress: string;
    decimals: number;
  };
  exchangeRate: {
    /** Token major units per one fiat major unit. */
    rate: PositiveRational;
    source: string;
    observedAt: string;
  };
  quotedAt: string;
  expiresAt: string;
};

export type FeeQuote = {
  quoteId: string;
  contractId: string;
  side: FeeSide;
  contractAmountMinor: string;
  feeBaseMinor: string;
  currency: string;
  fiatDecimals: number;
  feeRateBasisPoints: number;
  fiatFeeMinor: string;
  fiatRounding: RoundingMode;
  token: {
    symbol: string;
    contractAddress: string;
    decimals: number;
  };
  exchangeRate: {
    numerator: string;
    denominator: string;
    direction: "token_major_per_fiat_major";
    source: string;
    observedAt: string;
  };
  tokenAmountAtomic: string;
  tokenRounding: RoundingMode;
  quotedAt: string;
  expiresAt: string;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function positiveInteger(value: string, code: string): bigint {
  if (!/^\d+$/.test(value)) throw new Error(code);
  const parsed = BigInt(value);
  if (parsed <= 0n) throw new Error(code);
  return parsed;
}

function validInstant(value: string, code: string): number {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString() !== value) {
    throw new Error(code);
  }
  return parsed;
}

/**
 * Builds an itemized fee quote from explicit, server-supplied policy inputs.
 * This function has no provider, token defaults, persistence, or payment side effects.
 */
export function buildFeeQuote(input: FeeQuoteInput, tokenRounding: RoundingMode): FeeQuote {
  if (!UUID_PATTERN.test(input.quoteId) || !UUID_PATTERN.test(input.contractId)) {
    throw new Error("invalid_fee_quote_identity");
  }
  if (input.side !== "client" && input.side !== "freelancer") {
    throw new Error("invalid_fee_side");
  }
  const contractAmount = positiveInteger(input.contractAmountMinor, "invalid_contract_amount");
  const feeBase = positiveInteger(input.feeBaseMinor, "invalid_fee_base");
  if (feeBase > contractAmount) throw new Error("fee_base_exceeds_contract_amount");
  if (!/^[A-Z]{3}$/.test(input.currency)) throw new Error("invalid_fiat_currency");
  if (!Number.isInteger(input.fiatDecimals) || input.fiatDecimals < 0 || input.fiatDecimals > 6) {
    throw new Error("invalid_fiat_decimals");
  }
  if (!Number.isInteger(input.feeRateBasisPoints)
    || input.feeRateBasisPoints <= 0 || input.feeRateBasisPoints > 10_000) {
    throw new Error("invalid_fee_rate");
  }
  if (!/^[A-Z0-9]{2,16}$/.test(input.token.symbol)
    || !input.token.contractAddress.trim()
    || !Number.isInteger(input.token.decimals)
    || input.token.decimals < 0 || input.token.decimals > 36) {
    throw new Error("invalid_fee_token");
  }
  if (!input.exchangeRate.source.trim()) throw new Error("invalid_exchange_rate_source");

  const quotedAtMs = validInstant(input.quotedAt, "invalid_quote_timestamp");
  const expiresAtMs = validInstant(input.expiresAt, "invalid_quote_expiry");
  const observedAtMs = validInstant(input.exchangeRate.observedAt, "invalid_rate_timestamp");
  if (expiresAtMs <= quotedAtMs) throw new Error("fee_quote_expiry_must_follow_quote");
  if (observedAtMs > quotedAtMs) throw new Error("exchange_rate_from_future");

  const fiatFeeMinor = calculateFeeMinor(
    feeBase.toString(),
    input.feeRateBasisPoints,
    input.fiatRounding,
  );
  const tokenAmountAtomic = convertFiatMinorToTokenAtomic(
    fiatFeeMinor,
    input.fiatDecimals,
    input.token.decimals,
    input.exchangeRate.rate,
    tokenRounding,
  );

  return {
    quoteId: input.quoteId,
    contractId: input.contractId,
    side: input.side,
    contractAmountMinor: contractAmount.toString(),
    feeBaseMinor: feeBase.toString(),
    currency: input.currency,
    fiatDecimals: input.fiatDecimals,
    feeRateBasisPoints: input.feeRateBasisPoints,
    fiatFeeMinor,
    fiatRounding: input.fiatRounding,
    token: { ...input.token },
    exchangeRate: {
      numerator: input.exchangeRate.rate.numerator,
      denominator: input.exchangeRate.rate.denominator,
      direction: "token_major_per_fiat_major",
      source: input.exchangeRate.source,
      observedAt: input.exchangeRate.observedAt,
    },
    tokenAmountAtomic,
    tokenRounding,
    quotedAt: input.quotedAt,
    expiresAt: input.expiresAt,
  };
}
