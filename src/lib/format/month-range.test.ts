import { describe, expect, it } from "vitest";
import { monthRange, resolvePeriod } from "./month-range";

describe("monthRange", () => {
  it("returns the first and last day of a 30- and 31-day month", () => {
    expect(monthRange("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
  it("handles February in leap and common years", () => {
    expect(monthRange("2028-02").to).toBe("2028-02-29");
    expect(monthRange("2027-02").to).toBe("2027-02-28");
  });
  it("rejects malformed periods", () => {
    expect(() => monthRange("2026-13")).toThrow();
    expect(() => monthRange("2026/11")).toThrow();
    expect(() => monthRange("")).toThrow();
  });
});

describe("resolvePeriod", () => {
  it("keeps a valid period and falls back for anything else", () => {
    expect(resolvePeriod("2026-11", "2026-12")).toBe("2026-11");
    expect(resolvePeriod("2026-13", "2026-12")).toBe("2026-12");
    expect(resolvePeriod(undefined, "2026-12")).toBe("2026-12");
    expect(resolvePeriod(["2026-10", "2026-09"], "2026-12")).toBe("2026-10");
  });
});
