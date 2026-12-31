export type RoundingMode = "down" | "up" | "half_up";

export type PositiveRational = {
  numerator: string;
  denominator: string;
};

function positiveInteger(value: string | bigint, code: string): bigint {
  const parsed = typeof value === "bigint" ? value : /^\\d+$/.test(value) ? BigInt(value) : 0n;
  if (parsed <= 0n) throw new Error(code);
  return parsed;
}

function decimals(value: number, code: string): bigint {
  if (!Number.isInteger(value) || value < 0 || value > 36) throw new Error(code);
  return 10n ** BigInt(value);
}

/** Rounds a non-negative rational to an integer using an explicit policy. */
export function roundPositiveRational(
  numerator: bigint,
  denominator: bigint,
  mode: RoundingMode,
): bigint {
  if (numerator < 0n || denominator <= 0n) throw new Error("invalid_rational_amount");
  if (mode !== "down" && mode !== "up" && mode !== "half_up") {
    throw new Error("unsupported_rounding_mode");
  }
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder === 0n || mode === "down") return quotient;
  if (mode === "up") return quotient + 1n;
  if (mode === "half_up") return remainder * 2n >= denominator ? quotient + 1n : quotient;
  throw new Error("unsupported_rounding_mode");
}

/**
 * Calculates a fee in fiat minor units. The fee base and rounding policy are
 * explicit inputs; no floating-point arithmetic or implicit rounding is used.
 */
export function calculateFeeMinor(
  feeBaseMinor: string | bigint,
  feeRateBasisPoints: number,
  rounding: RoundingMode,
): string {
  const base = positiveInteger(feeBaseMinor, "invalid_fee_base");
  if (!Number.isInteger(feeRateBasisPoints) || feeRateBasisPoints <= 0 || feeRateBasisPoints > 10_000) {
    throw new Error("invalid_fee_rate");
  }
  return roundPositiveRational(base * BigInt(feeRateBasisPoints), 10_000n, rounding).toString();
}

/**
 * Converts a fiat fee in minor units to token atomic units.
 * rate = token major units per one fiat major unit.
 */
export function convertFiatMinorToTokenAtomic(
  fiatFeeMinor: string | bigint,
  fiatDecimals: number,
  tokenDecimals: number,
  rate: PositiveRational,
  rounding: RoundingMode,
): string {
  const fiatMinor = positiveInteger(fiatFeeMinor, "invalid_fiat_fee");
  const fiatScale = decimals(fiatDecimals, "invalid_fiat_decimals");
  const tokenScale = decimals(tokenDecimals, "invalid_token_decimals");
  const rateNumerator = positiveInteger(rate.numerator, "invalid_exchange_rate");
  const rateDenominator = positiveInteger(rate.denominator, "invalid_exchange_rate");
  const numerator = fiatMinor * rateNumerator * tokenScale;
  const denominator = fiatScale * rateDenominator;
  return roundPositiveRational(numerator, denominator, rounding).toString();
}
