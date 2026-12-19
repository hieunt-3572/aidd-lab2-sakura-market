import { describe, expect, it } from "vitest";
import { buyerBlockReason, type ParticipantForCheck } from "./participant-eligibility";

const middleman: ParticipantForCheck = {
  kind: "middleman", basis: "permit", status: "active",
  valid_from: "2024-04-01", valid_to: "2027-03-31", daily_limit: null,
};

describe("buyerBlockReason", () => {
  it("allows a valid buyer", () => {
    expect(buyerBlockReason(middleman, "2026-12-18")).toBeNull();
  });

  it("rejects a wholesaler as buyer", () => {
    const w = { ...middleman, kind: "wholesaler", basis: "market_registration" } as const;
    expect(buyerBlockReason(w, "2026-12-18")).toContain("卸売業者");
  });

  it("names 許可 for a middleman and 承認 for a buyer participant, never mixing them", () => {
    expect(buyerBlockReason({ ...middleman, valid_to: "2026-11-30" }, "2026-12-01")).toContain("許可");
    const bp = { ...middleman, kind: "buyer_participant", basis: "approval", valid_to: "2026-11-30" } as const;
    const reason = buyerBlockReason(bp, "2026-12-01");
    expect(reason).toContain("承認");
    expect(reason).not.toContain("許可");
  });

  it("treats the last valid day as valid and the day after as invalid", () => {
    const p = { ...middleman, valid_to: "2026-11-30" };
    expect(buyerBlockReason(p, "2026-11-30")).toBeNull();
    expect(buyerBlockReason(p, "2026-12-01")).not.toBeNull();
  });

  it("rejects before the start date", () => {
    expect(buyerBlockReason(middleman, "2024-03-31")).not.toBeNull();
  });

  it("rejects suspended, expired and under-review participants", () => {
    expect(buyerBlockReason({ ...middleman, status: "suspended" }, "2026-12-18")).toContain("一時停止");
    expect(buyerBlockReason({ ...middleman, status: "expired" }, "2026-12-18")).not.toBeNull();
    expect(buyerBlockReason({ ...middleman, status: "under_review" }, "2026-12-18")).toContain("再審査");
  });

  it("enforces the daily participation limit of a buyer participant (参加上限)", () => {
    const bp = { ...middleman, kind: "buyer_participant", basis: "approval", daily_limit: 800_000 } as const;
    expect(buyerBlockReason(bp, "2026-12-18", { todayAmount: 700_000, newAmount: 100_000 })).toBeNull();
    expect(buyerBlockReason(bp, "2026-12-18", { todayAmount: 700_000, newAmount: 100_001 })).toContain("参加上限");
  });

  it("accepts an open-ended registration (no end date)", () => {
    const buyer = { ...middleman, kind: "buyer", basis: "site_registration", valid_to: null } as const;
    expect(buyerBlockReason(buyer, "2030-01-01")).toBeNull();
  });
});
