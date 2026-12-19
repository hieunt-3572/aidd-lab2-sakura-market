import { describe, expect, it } from "vitest";
import { summarizeIncentivesByBuyer, type TradeWithPayment } from "./incentive-period-summary";

const rule = { tiers: [{ min_amount: 0, rate: 0.002 }, { min_amount: 1_000_000, rate: 0.003 }], tax_factor: 1.1 };
const buyerA = { id: "a", code: "M-01", name: "丸八商店", payment_terms_days: 10 };
const buyerB = { id: "b", code: "R-02", name: "鮮魚 たなか", payment_terms_days: 7 };

const trade = (buyer: typeof buyerA, business_date: string, amount: number, paid: string | null): TradeWithPayment =>
  ({ business_date, amount, buyer, payments: paid ? { paid_date: paid } : null });

describe("summarizeIncentivesByBuyer", () => {
  it("sums each buyer's period separately and applies that buyer's payment terms", () => {
    const rows = summarizeIncentivesByBuyer([
      trade(buyerA, "2026-11-02", 600_000, "2026-11-12"),
      trade(buyerA, "2026-11-20", 500_000, "2026-11-25"),
      trade(buyerB, "2026-11-05", 100_000, "2026-11-12"),
    ], rule, "2026-12-19");
    const a = rows.find((r) => r.buyer.id === "a")!;
    const b = rows.find((r) => r.buyer.id === "b")!;
    expect(a.eligibleAmount).toBe(1_100_000);
    expect(a.rate).toBe(0.003);
    expect(a.incentive).toBe(3_630);
    expect(b.incentive).toBe(220);
  });

  it("uses the buyer's own terms: paid on day 8 is late for 7-day terms", () => {
    const rows = summarizeIncentivesByBuyer([trade(buyerB, "2026-11-05", 100_000, "2026-11-13")], rule, "2026-12-19");
    expect(rows[0].lateCount).toBe(1);
    expect(rows[0].incentive).toBe(0);
  });

  it("sorts by buyer code and returns nothing for no trades", () => {
    expect(summarizeIncentivesByBuyer([], rule, "2026-12-19")).toEqual([]);
    const rows = summarizeIncentivesByBuyer([
      trade(buyerB, "2026-11-05", 1, "2026-11-05"), trade(buyerA, "2026-11-05", 1, "2026-11-05"),
    ], rule, "2026-12-19");
    expect(rows.map((r) => r.buyer.code)).toEqual(["M-01", "R-02"]);
  });
});
