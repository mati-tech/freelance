import { describe, expect, it } from "vitest";
import {
  calculateFeeMinor,
  convertFiatMinorToTokenAtomic,
  roundPositiveRational,
} from "./fee-math.js";

describe("exact fiat fee calculation", () => {
  it("calculates the agreed 3% rate in minor units without floating point", () => {
    expect(calculateFeeMinor("10000", 300, "half_up")).toBe("300");
    expect(calculateFeeMinor("123456789012345678901", 300, "down"))
      .toBe("3703703670370370367");
  });

  it("requires an explicit fee rounding policy", () => {
    expect(calculateFeeMinor("1", 300, "down")).toBe("0");
    expect(calculateFeeMinor("1", 300, "up")).toBe("1");
    expect(calculateFeeMinor("167", 300, "half_up")).toBe("5");
  });

  it("converts fiat minor units to token atomic units using a rational rate", () => {
    expect(convertFiatMinorToTokenAtomic("100", 2, 6, {
      numerator: "5",
      denominator: "4",
    }, "half_up")).toBe("1250000");
  });

  it("rounds token atomic fractions only according to the supplied policy", () => {
    const rate = { numerator: "1", denominator: "3" };
    expect(convertFiatMinorToTokenAtomic("1", 0, 0, rate, "down")).toBe("0");
    expect(convertFiatMinorToTokenAtomic("1", 0, 0, rate, "up")).toBe("1");
    expect(convertFiatMinorToTokenAtomic("2", 0, 0, rate, "half_up")).toBe("1");
  });

  it("rejects invalid bases, rates, decimals, and rational denominators", () => {
    expect(() => calculateFeeMinor("0", 300, "down")).toThrow("invalid_fee_base");
    expect(() => calculateFeeMinor("100", 10001, "down")).toThrow("invalid_fee_rate");
    expect(() => convertFiatMinorToTokenAtomic("100", 2, 6, {
      numerator: "1",
      denominator: "0",
    }, "down")).toThrow("invalid_exchange_rate");
    expect(() => convertFiatMinorToTokenAtomic("100", 37, 6, {
      numerator: "1",
      denominator: "1",
    }, "down")).toThrow("invalid_fiat_decimals");
  });

  it("rejects invalid rational rounding inputs", () => {
    expect(() => roundPositiveRational(-1n, 2n, "down")).toThrow("invalid_rational_amount");
    expect(() => roundPositiveRational(1n, 0n, "down")).toThrow("invalid_rational_amount");
  });
});
