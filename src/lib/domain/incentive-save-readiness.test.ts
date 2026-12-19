import { describe, expect, it } from "vitest";
import { incentiveSaveBlocker } from "./incentive-save-readiness";

const buyer = { id: "b1", code: "B-01", name: "買受人", payment_terms_days: 10 };
const trade = (business_date: string, paid_date: string | null) => ({ business_date, amount: 1000, buyer, payments: paid_date ? { paid_date } : null });

describe("incentiveSaveBlocker", () => {
  const base = { periodEnd: "2026-11-30", today: "2026-12-19", underCorrectionCount: 0 };

  it("allows saving once every trade is paid or past its due date", () => {
    expect(incentiveSaveBlocker({ ...base, trades: [trade("2026-11-30", "2026-12-08"), trade("2026-11-02", null)] })).toBeNull();
  });
  it("refuses while the period has not ended", () => {
    expect(incentiveSaveBlocker({ ...base, today: "2026-11-30", trades: [] })).toMatch("期間が終わっていない");
  });
  it("refuses while an unpaid trade is still within its payment terms", () => {
    // 11/30 + 10 days = due 12/10; on 12/10 the buyer can still pay on time.
    expect(incentiveSaveBlocker({ ...base, today: "2026-12-10", trades: [trade("2026-11-30", null)] })).toMatch("支払期限前の未入金");
  });
  it("allows saving the day after the last due date passes unpaid", () => {
    expect(incentiveSaveBlocker({ ...base, today: "2026-12-11", trades: [trade("2026-11-30", null)] })).toBeNull();
  });
  it("refuses while a trade of the period is under correction", () => {
    expect(incentiveSaveBlocker({ ...base, underCorrectionCount: 1, trades: [] })).toMatch("訂正中");
  });
});
