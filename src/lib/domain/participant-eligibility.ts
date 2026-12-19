/** Whether a participant may buy on a date. 許可 and 承認 are separate bases (RFP 12-06), checked at trade and delivery time (FIG-014). */
import { BASIS_LABEL } from "./market-labels";

export type ParticipantForCheck = {
  kind: string;
  basis: string;
  status: string;
  valid_from: string;
  valid_to: string | null;
  daily_limit: number | null;
};

export type LimitContext = { todayAmount: number; newAmount: number };

export function buyerBlockReason(p: ParticipantForCheck, onDate: string, limit?: LimitContext): string | null {
  const basis = BASIS_LABEL[p.basis] ?? p.basis;
  if (p.kind === "wholesaler") return "卸売業者は買い手として取引できません";
  if (p.status === "suspended") return `${basis}が一時停止中のため取引できません`;
  if (p.status === "under_review") return `${basis}が再審査中のため取引できません`;
  if (p.status === "expired") return `${basis}が失効しているため取引できません`;
  if (onDate < p.valid_from || (p.valid_to !== null && onDate > p.valid_to)) {
    return `${basis}の有効期間外です（${p.valid_from}〜${p.valid_to ?? "期限なし"}）`;
  }
  if (p.daily_limit !== null && limit && limit.todayAmount + limit.newAmount > p.daily_limit) {
    return `参加上限（1日 ${p.daily_limit.toLocaleString("ja-JP")}円）を超えます`;
  }
  return null;
}
