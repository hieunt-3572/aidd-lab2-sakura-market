export const KIND_LABEL: Record<string, string> = {
  wholesaler: "卸売業者",
  middleman: "仲卸",
  buyer_participant: "売買参加者",
  buyer: "買出人",
};

export const BASIS_LABEL: Record<string, string> = {
  market_registration: "市場登録",
  permit: "許可",
  approval: "承認",
  site_registration: "取引地点登録",
};

export const BASIS_FOR_KIND: Record<string, string> = {
  wholesaler: "market_registration",
  middleman: "permit",
  buyer_participant: "approval",
  buyer: "site_registration",
};

export const PARTICIPANT_STATUS_LABEL: Record<string, string> = {
  active: "有効",
  suspended: "一時停止",
  expired: "失効",
  under_review: "再審査中",
};

export const LOT_STATUS_LABEL: Record<string, string> = {
  received: "受付済",
  evaluated: "評価済",
  on_sale: "販売中",
  sold_out: "完売",
};

export const DEAL_TYPE_LABEL: Record<string, string> = { aitai: "相対取引", seri: "せり" };

export const TRADE_STATUS_LABEL: Record<string, string> = {
  pending: "確認待ち",
  confirmed: "確定",
  cancelled: "取消",
  under_correction: "訂正申請中",
};

export const CORRECTION_STATUS_LABEL: Record<string, string> = { pending: "承認待ち", approved: "承認", rejected: "却下" };

export const DELIVERY_STATUS_LABEL: Record<string, string> = { done: "完了", exception: "例外", hold: "保留" };

export const RULE_STATUS_LABEL: Record<string, string> = { draft: "起票中", approved: "承認済", rolled_back: "ロールバック" };

export const ROLE_LABEL: Record<string, string> = {
  sys_admin: "システム管理者",
  participant_admin: "参加者管理（市場運営）",
  intake: "受付担当",
  judge: "評価担当",
  trade: "取引担当",
  trade_manager: "取引責任者（承認）",
  delivery: "配送担当",
  settlement: "照合事務",
  settlement_manager: "照合責任者（訂正承認・締め）",
  rule_admin: "ルール管理者",
  rule_approver: "照合部門長（規程承認）",
};

export const ALL_ROLES = Object.keys(ROLE_LABEL);
