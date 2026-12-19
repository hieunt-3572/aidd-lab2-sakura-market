# 01 — ER 図（本番目標）

> 対象: 桜水産市場 取引管理システム／LAB 4 詳細設計 ／ 日付: 2026-12-19
> DBMS: PostgreSQL。図は領域ごとに分け、他の領域のテーブルは名前だけ（属性なし）で示す。列の詳細は [02-table-definitions](02-table-definitions.md)、プロトタイプとの差分は [03-diff-vs-lab2-prototype](03-diff-vs-lab2-prototype.md)。
> 監査列（`created_at`、`created_by` など）は図では主要なものだけ記す。

## 0. 領域とプロトタイプ（LAB 2）のテーブルの対応

| 領域 | 本設計のテーブル（49） | LAB 2 の対応テーブル（13） |
|---|---|---|
| A. 認証・権限・監査 | staff_accounts、staff_role_assignments、shared_devices、security_events、audit_logs、personal_data_access_logs | profiles、audit_logs |
| B. 参加者・参加資格 | participants、participant_qualifications、qualification_status_history、participant_trade_limits、participant_payment_terms、participant_contacts、appi_requests | participants、participant_status_history |
| C. カレンダー・マスタ | market_calendar、business_days、business_day_lock_events、items、consignors、reason_codes | business_days |
| D. ロット・取引・訂正 | lots、lot_evaluations、lot_quantity_movements、trades、seri_results、eligibility_checks、correction_requests、correction_approvals、trade_adjustments | lots、lot_evaluations、trades、trade_corrections |
| E. 引渡し・照合・入金 | deliveries、sync_conflicts、daily_reconciliations、reconciliation_gap_notes、disputes、payment_records、payment_allocations、payment_import_batches、attachments | deliveries、payments |
| F. 規程・奨励金 | rule_versions、incentive_periods、incentive_runs、incentive_results、incentive_result_lines、incentive_adjustments | rule_versions、incentive_results |
| G. 連携・運用・移行 | accounting_export_batches、accounting_export_lines、notifications、notification_settings、job_runs、migration_batches、legacy_id_map | （なし） |

ビュー: `trade_effective_v`（取引の実効値・実効状態＝元の値＋調整行）、`trade_delivery_status_v`（待機中／引渡し中／完了／例外／保留）。

---

## A. 認証・権限・監査

```mermaid
erDiagram
  staff_accounts ||--o{ staff_role_assignments : "ロール付与"
  staff_accounts }o--o| participants : "wholesaler_id 卸売業者スコープ"
  shared_devices ||--o{ security_events : "端末"
  staff_accounts ||--o{ security_events : "対象者"
  staff_accounts ||--o{ audit_logs : "実行者"
  staff_accounts ||--o{ personal_data_access_logs : "閲覧者"
  participants ||--o{ personal_data_access_logs : "閲覧対象"

  staff_accounts {
    uuid id PK
    text idp_subject UK "IdP の subject"
    text staff_code UK "PIN 切替用の職員コード"
    text email
    text display_name
    uuid wholesaler_id FK "null は市場運営 全社"
    staff_status status "active suspended locked retired"
    text pin_hash "null 可"
    int failed_attempts
    boolean is_system "バッチ 移行 の実行者"
  }
  staff_role_assignments {
    uuid id PK
    uuid staff_id FK
    app_role role
    uuid granted_by FK
    timestamptz granted_at
    uuid revoked_by FK
    timestamptz revoked_at
    text reason
  }
  shared_devices {
    uuid id PK
    text device_code UK
    text location
    text token_hash
    device_status status
    uuid registered_by FK
    int pending_ops_count
    date pending_oldest_business_date
    timestamptz last_sync_at
  }
  security_events {
    bigint id PK
    timestamptz at
    text event_type "login_failed lockout closed_day_write ..."
    uuid staff_id FK
    uuid device_id FK
    inet ip
    jsonb detail
  }
  audit_logs {
    bigint id PK
    timestamptz at "月別パーティション"
    uuid actor_staff_id FK "空にしない"
    uuid device_id
    uuid request_id
    text operation "業務操作名"
    text reason
    text table_name
    text record_id
    date business_date
    uuid participant_id
    text trade_code
    text action "INSERT UPDATE"
    jsonb before_values
    jsonb after_values
  }
  personal_data_access_logs {
    bigint id PK
    timestamptz at
    uuid staff_id FK
    uuid participant_id FK
    text purpose
  }
```

## B. 参加者・参加資格（許可と承認を分ける）

```mermaid
erDiagram
  participants ||--o{ participant_qualifications : "参加根拠"
  participant_qualifications ||--o{ qualification_status_history : "状態履歴"
  participant_qualifications |o--o| participant_qualifications : "superseded_by 更新"
  participants ||--o{ participant_trade_limits : "参加上限 売買参加者のみ"
  participants ||--o{ participant_payment_terms : "支払条件の版"
  participants ||--o{ participant_contacts : "連絡先 個人情報"
  participants ||--o{ appi_requests : "本人請求"

  participants {
    uuid id PK
    text code UK
    participant_kind kind "UK id kind 複合"
    text name
    boolean is_individual "個人事業主 APPI"
    timestamptz created_at
  }
  participant_qualifications {
    uuid id PK
    uuid participant_id FK
    participant_kind kind FK "participants の id kind へ複合FK"
    qualification_basis basis "market_registration permit participation_approval site_registration"
    text basis_no
    text issued_by
    date valid_from
    date valid_to "null は期限なし"
    qualification_status status "active suspended expired under_review revoked"
    uuid superseded_by FK
  }
  qualification_status_history {
    uuid id PK
    uuid qualification_id FK
    qualification_status from_status
    qualification_status to_status
    text reason
    text release_condition "FIG-004 承認 条件付き 再審査"
    uuid changed_by FK
    timestamptz changed_at
  }
  participant_trade_limits {
    uuid id PK
    uuid participant_id FK
    participant_kind kind FK "buyer_participant に限る"
    text limit_type "daily_amount Q22"
    numeric limit_value
    date effective_from
    date effective_to
  }
  participant_payment_terms {
    uuid id PK
    uuid participant_id FK
    int terms_days
    date effective_from
    date effective_to
  }
  participant_contacts {
    uuid id PK
    uuid participant_id FK
    text contact_name
    text phone
    text email
    text address
    boolean usage_suspended "利用停止"
    timestamptz anonymized_at
  }
  appi_requests {
    uuid id PK
    uuid participant_id FK
    text request_type "disclosure correction suspension deletion"
    date received_on
    date due_on
    text status
    uuid handled_by FK
  }
```

## C. カレンダー・マスタ

```mermaid
erDiagram
  market_calendar ||--o| business_days : "開場日だけ業務日になる"
  business_days ||--o{ business_day_lock_events : "締め 締め解除"
  business_days ||--o| daily_reconciliations : "照合表"
  business_days ||--o{ reconciliation_gap_notes : "差異メモ"
  items ||--o{ lots : "品目"
  consignors ||--o{ lots : "荷主 船"
  reason_codes ||--o{ deliveries : "例外理由"
  reason_codes ||--o{ correction_requests : "訂正理由"

  market_calendar {
    date calendar_date PK
    boolean is_market_day
    text note
    uuid registered_by FK
  }
  business_days {
    date business_date PK
    business_day_status status "open closed"
    timestamptz opened_at
    uuid closed_by FK
    timestamptz closed_at
  }
  business_day_lock_events {
    uuid id PK
    date business_date FK
    text action "close reopen_request reopen_approve reopen_reject"
    text reason
    uuid actor FK
    timestamptz at
  }
  items {
    uuid id PK
    text item_code UK
    text name
    text default_unit
    text tax_category "N-01"
    boolean active
  }
  consignors {
    uuid id PK
    text code UK
    text name
    text consignor_type "荷主 船 漁協"
    boolean active
  }
  reason_codes {
    text code PK
    text category "delivery_exception correction dispute cancel"
    text label
    boolean active
  }
```

## D. ロット・取引・訂正

```mermaid
erDiagram
  business_days ||--o{ lots : "業務日"
  participants ||--o{ lots : "wholesaler_id 卸売業者"
  lots ||--o{ lot_evaluations : "評価"
  lots ||--o{ lot_quantity_movements : "数量台帳"
  lots ||--o{ trades : "取引"
  business_days ||--o{ trades : "業務日"
  participants ||--o{ trades : "seller_id buyer_id"
  participant_qualifications ||--o{ trades : "buyer_qualification_id 根拠"
  trades ||--o| seri_results : "せり明細"
  participants ||--o{ eligibility_checks : "判定対象"
  trades ||--o{ correction_requests : "訂正申請（target_type と target_id で参照、FK なし）"
  correction_requests ||--o{ correction_approvals : "段ごとの承認"
  correction_requests ||--o{ trade_adjustments : "反対仕訳 差分"
  trades ||--o{ trade_adjustments : "調整"
  business_days ||--o{ trade_adjustments : "posted_business_date 計上日"

  lots {
    uuid id PK
    text lot_code UK
    text temp_code "端末の仮番号"
    uuid client_op_id UK "オフライン冪等キー"
    date business_date FK
    uuid item_id FK
    uuid consignor_id FK
    uuid wholesaler_id FK
    numeric quantity
    text unit
    numeric available_qty "0 以上"
    lot_status status
  }
  lot_evaluations {
    uuid id PK
    uuid lot_id FK
    text freshness
    text grade
    uuid evaluated_by FK
    uuid supersedes_id FK
  }
  lot_quantity_movements {
    bigint id PK
    uuid lot_id FK
    text movement_type "receive reserve release adjust"
    numeric quantity_delta
    text ref_type
    uuid ref_id
  }
  trades {
    uuid id PK
    text trade_code UK
    date business_date FK
    deal_type deal_type "aitai seri"
    uuid lot_id FK
    uuid seller_id FK
    uuid buyer_id FK
    uuid buyer_qualification_id FK
    numeric quantity "確定後は不変"
    numeric unit_price
    numeric amount
    numeric tax_amount
    date payment_due_date
    trade_status status "pending confirmed cancelled"
    uuid created_by FK
    uuid decided_by FK "created_by と別人"
  }
  seri_results {
    uuid trade_id PK, FK
    timestamptz auctioned_at
    text form_no "FORM-SERI-01"
    uuid confirmed_by FK
  }
  eligibility_checks {
    bigint id PK
    uuid participant_id FK
    uuid qualification_id FK
    text check_point "trade_entry trade_approval delivery hold_release correction"
    date business_date
    text ref_type
    uuid ref_id
    text result "ok rejected hold"
    text reason
  }
  correction_requests {
    uuid id PK
    text request_code UK
    text target_type "trade delivery payment"
    uuid target_id
    date target_business_date
    int required_levels "1 未締め 2 締め済み"
    text reason_code FK
    jsonb before_values
    jsonb after_values
    correction_status status
    uuid requested_by FK
  }
  correction_approvals {
    uuid id PK
    uuid request_id FK
    int level
    text decision "approve reject request_info"
    uuid decided_by FK "申請者 他段と別人"
    timestamptz decided_at
  }
  trade_adjustments {
    uuid id PK
    uuid trade_id FK
    uuid correction_request_id FK
    text adjustment_type "reversal re_entry"
    numeric quantity_delta
    numeric amount_delta
    numeric tax_delta
    date posted_business_date FK
  }
```

## E. 引渡し・照合・入金・証憑

```mermaid
erDiagram
  trades ||--o{ deliveries : "分割引渡し"
  business_days ||--o{ deliveries : "引渡しの業務日"
  shared_devices ||--o{ deliveries : "記録端末"
  shared_devices ||--o{ sync_conflicts : "送信元端末"
  business_days ||--o{ disputes : "業務日"
  trades ||--o{ disputes : "対象取引"
  participants ||--o{ payment_records : "入金者"
  payment_import_batches ||--o{ payment_records : "CSV 取込"
  payment_records ||--o{ payment_allocations : "配分"
  trades ||--o{ payment_allocations : "入金消込"
  attachments }o--o| deliveries : "owner 証憑"

  deliveries {
    uuid id PK
    uuid trade_id FK
    int seq
    date business_date FK
    numeric quantity
    delivery_status status "done exception hold released"
    text exception_reason_code FK
    uuid client_op_id UK
    uuid device_id FK
    timestamptz handed_over_at "端末の時刻"
    timestamptz recorded_at "サーバーの時刻"
    uuid released_by FK
  }
  sync_conflicts {
    uuid id PK
    uuid client_op_id
    uuid device_id FK
    text op_type "lot_receive delivery_record"
    text conflict_type
    jsonb payload
    text status "open resolved discarded"
    uuid resolved_by FK
  }
  daily_reconciliations {
    uuid id PK
    date business_date UK
    jsonb totals "件数 金額 相対 せり"
    int diff_count
    text status "draft confirmed"
    uuid prepared_by FK
  }
  disputes {
    uuid id PK
    text dispute_code UK
    uuid trade_id FK
    date business_date FK
    text cause_code
    uuid owner_staff_id FK
    date due_on
    text status
    text result
  }
  payment_records {
    uuid id PK
    uuid participant_id FK
    date paid_date
    numeric amount
    text source "manual csv"
    uuid import_batch_id FK
    text status "active voided"
  }
  payment_allocations {
    uuid id PK
    uuid payment_id FK
    uuid trade_id FK
    numeric amount
  }
  payment_import_batches {
    uuid id PK
    text file_sha256 UK
    int row_count
    int error_count
    uuid imported_by FK
  }
  attachments {
    uuid id PK
    text owner_type
    uuid owner_id
    text storage_key
    text sha256
    text retention_class "doc_7y evidence_3y_cold"
    text storage_tier "hot cold"
    uuid uploaded_by FK
  }
```

## F. 規程・完納奨励金

```mermaid
erDiagram
  rule_versions |o--o{ rule_versions : "rollback_of_version_id"
  incentive_periods ||--o{ incentive_runs : "計算回"
  rule_versions ||--o{ incentive_runs : "適用版"
  incentive_runs ||--o{ incentive_results : "参加者別"
  participants ||--o{ incentive_results : "対象者"
  incentive_results ||--o{ incentive_result_lines : "取引別明細"
  trades ||--o{ incentive_result_lines : "対象取引"
  incentive_periods ||--o{ incentive_adjustments : "applied_period 計上期"
  trade_adjustments |o--o{ incentive_adjustments : "差額の原因"

  rule_versions {
    uuid id PK
    text rule_type "incentive_rate payment_terms"
    int version_no "rule_type ごとに UK"
    date effective_from
    jsonb parameters "JSON スキーマで検証"
    rule_status status "draft approved withdrawn"
    uuid rollback_of_version_id FK
    uuid created_by FK
    uuid approved_by FK "created_by と別人"
  }
  incentive_periods {
    text period_code PK "YYYY-MM"
    date start_date
    date end_date
    text status "open locked"
    uuid locked_by FK
  }
  incentive_runs {
    uuid id PK
    text period_code FK
    uuid rule_version_id FK
    text status "calculated confirmed discarded"
    uuid requested_by FK
    uuid confirmed_by FK "requested_by と別人"
    text input_hash
  }
  incentive_results {
    uuid id PK
    uuid run_id FK
    uuid participant_id FK
    numeric eligible_amount
    numeric rate
    numeric tax_factor
    numeric incentive_amount
    int late_count
  }
  incentive_result_lines {
    uuid id PK
    uuid result_id FK
    uuid trade_id FK
    numeric amount
    date due_date
    date paid_date
    boolean is_late
  }
  incentive_adjustments {
    uuid id PK
    uuid participant_id FK
    text source_period
    text applied_period FK
    uuid trade_adjustment_id FK
    numeric amount_delta
    text reason
  }
```

## G. 連携・運用・移行

```mermaid
erDiagram
  business_days ||--o{ accounting_export_batches : "締め済み業務日"
  accounting_export_batches ||--o{ accounting_export_lines : "行"
  participants ||--o{ accounting_export_lines : "参加者"
  staff_accounts ||--o{ notifications : "社内宛先"
  participants ||--o{ notifications : "外部宛先"
  migration_batches ||--o{ legacy_id_map : "移行キー"

  accounting_export_batches {
    uuid id PK
    text batch_code UK "ACC-YYYYMMDD-NN"
    date business_date FK
    int row_count
    numeric total_amount
    text sha256
    text status "generated delivered failed"
    int attempts
  }
  accounting_export_lines {
    uuid id PK
    uuid batch_id FK
    uuid participant_id FK
    numeric total_amount
    numeric tax_amount
    text line_status "保留 確認済み 調整済み"
    text source_trade_code
  }
  notifications {
    uuid id PK
    text event_type
    text severity "normal critical"
    text channel "in_app email"
    uuid recipient_staff_id FK
    uuid recipient_participant_id FK
    text idempotency_key UK
    text status "queued sent failed dead"
    int attempts
  }
  notification_settings {
    uuid id PK
    text event_type UK
    jsonb recipients
    text send_window
  }
  job_runs {
    uuid id PK
    text job_name
    date business_date
    text status
    timestamptz started_at
    text error
  }
  migration_batches {
    uuid id PK
    text wave "W1 W2 W3"
    int rehearsal_no
    jsonb counts
    text status
  }
  legacy_id_map {
    text entity PK
    text legacy_key PK
    uuid new_id
    uuid batch_id FK
  }
```
