import { describe, expect, it } from "vitest";
import { formatTaxFactor } from "./format-japanese-values";

describe("formatTaxFactor", () => {
  it.each([
    [1.1, "110/100"],
    ["1.1", "110/100"],
    [1.08, "108/100"],
    [1, "100/100"],
  ])("shows %s as %s without floating-point noise", (factor, expected) => {
    expect(formatTaxFactor(factor)).toBe(expected);
  });
});
