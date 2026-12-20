import { describe, expect, it } from "vitest";
import { summarizeSettlementDay } from "./settlement-day-summary";

const trade = (code: string, deal_type: string, status: string, booked_amount: number) => ({ trade_code: code, deal_type, status, booked_amount });
const adj = (code: string, deal_type: string, status: string, amount_delta: number) => ({ amount_delta, trade: { trade_code: code, deal_type, status } });

describe("summarizeSettlementDay", () => {
  it("adds corrections posted on the day to the day's booked amounts, per deal type", () => {
    const s = summarizeSettlementDay(
      [trade("T1", "aitai", "confirmed", 1000), trade("T2", "seri", "confirmed", 500)],
      [adj("T0", "aitai", "confirmed", -800), adj("T0", "aitai", "confirmed", 600)],
    );
    expect(s.byType.aitai).toEqual({ count: 1, booked: 1000, adjustment: -200, total: 800 });
    expect(s.byType.seri).toEqual({ count: 1, booked: 500, adjustment: 0, total: 500 });
    expect(s.correctedTradeCount).toBe(1);
  });

  it("drops a cancelled trade from both the booked column and its posted adjustments", () => {
    const s = summarizeSettlementDay(
      [trade("T1", "aitai", "cancelled", 200)],
      [adj("T1", "aitai", "cancelled", -200), adj("T1", "aitai", "cancelled", 100)],
    );
    expect(s.byType.aitai).toEqual({ count: 0, booked: 0, adjustment: 0, total: 0 });
    expect(s.correctedTradeCount).toBe(0);
  });

  it("counts a trade under correction as live and an empty day as zero", () => {
    expect(summarizeSettlementDay([trade("T1", "aitai", "under_correction", 300)], []).byType.aitai.total).toBe(300);
    expect(summarizeSettlementDay([], []).byType.seri).toEqual({ count: 0, booked: 0, adjustment: 0, total: 0 });
  });
});
