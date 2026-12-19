import { describe, expect, it } from "vitest";
import { activeRuleVersion, calculateIncentive, dueDateOf, pickRate } from "./incentive-calculation";

const tiers = [
  { min_amount: 0, rate: 0.002 },
  { min_amount: 1_000_000, rate: 0.003 },
  { min_amount: 5_000_000, rate: 0.005 },
];

describe("pickRate", () => {
  it("uses the highest tier whose threshold is reached", () => {
    expect(pickRate(tiers, 999_999)).toBe(0.002);
    expect(pickRate(tiers, 1_000_000)).toBe(0.003);
    expect(pickRate(tiers, 7_000_000)).toBe(0.005);
  });
  it("returns 0 when no tier applies or there are no tiers", () => {
    expect(pickRate([{ min_amount: 100, rate: 0.01 }], 50)).toBe(0);
    expect(pickRate([], 1_000)).toBe(0);
  });
});

describe("dueDateOf", () => {
  it("adds the participant's payment terms, across a month end", () => {
    expect(dueDateOf("2026-11-25", 10)).toBe("2026-12-05");
    expect(dueDateOf("2026-12-28", 7)).toBe("2027-01-04");
  });
});

describe("calculateIncentive (BR-INC-01)", () => {
  const onTime = (amount: number) => ({ amount, dueDate: "2026-11-15", paidDate: "2026-11-15" });

  it("applies rate and the 110/100 tax factor, rounding down to the yen", () => {
    const r = calculateIncentive([onTime(1_234_567)], tiers, 1.1, "2026-12-01");
    expect(r.eligibleAmount).toBe(1_234_567);
    expect(r.rate).toBe(0.003);
    expect(r.incentive).toBe(4_074); // floor(1,234,567 × 0.003 × 1.1) = floor(4074.0711)
  });

  it("pays nothing for the whole period when even one payment is one day late", () => {
    const late = { amount: 10_000, dueDate: "2026-11-15", paidDate: "2026-11-16" };
    const r = calculateIncentive([onTime(2_000_000), late], tiers, 1.1, "2026-12-01");
    expect(r.lateCount).toBe(1);
    expect(r.incentive).toBe(0);
  });

  it("counts an unpaid trade past its due date as late, and one not yet due as unpaid", () => {
    const pastDue = { amount: 5_000, dueDate: "2026-11-20", paidDate: null };
    const notDue = { amount: 5_000, dueDate: "2026-12-10", paidDate: null };
    const r = calculateIncentive([onTime(100_000), pastDue, notDue], tiers, 1.1, "2026-12-01");
    expect(r.lateCount).toBe(1);
    expect(r.unpaidCount).toBe(1);
    expect(r.incentive).toBe(0);
  });

  it("returns zeros for an empty period", () => {
    const r = calculateIncentive([], tiers, 1.1, "2026-12-01");
    expect(r).toMatchObject({ eligibleAmount: 0, incentive: 0, tradeCount: 0 });
  });

  it("does not drift with floating point on exact values", () => {
    const r = calculateIncentive([onTime(1_000_000)], tiers, 1.1, "2026-12-01");
    expect(r.incentive).toBe(3_300);
  });
});

describe("activeRuleVersion", () => {
  const versions = [
    { id: "v1", status: "approved", effective_from: "2026-04-01" },
    { id: "v2", status: "rolled_back", effective_from: "2026-10-01" },
    { id: "v3", status: "draft", effective_from: "2026-11-01" },
    { id: "v4", status: "approved", effective_from: "2027-04-01" },
  ] as const;

  it("picks the latest approved version effective on the date, skipping rolled back and drafts", () => {
    expect(activeRuleVersion([...versions], "2026-11-30")?.id).toBe("v1");
    expect(activeRuleVersion([...versions], "2027-04-01")?.id).toBe("v4");
  });
  it("returns null when nothing is effective yet", () => {
    expect(activeRuleVersion([...versions], "2026-03-31")).toBeNull();
  });
});
