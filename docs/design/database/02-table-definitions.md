# 02 — テーブル定義

> 対象: 桜水産市場 取引管理システム／LAB 4 詳細設計 ／ 日付: 2026-12-19
> 主要テーブル（§2）は列まで、その他（§3）は目的・主要列・保管だけを書く。図は [01-er-diagram](01-er-diagram.md)。
> 共通: 主キーは `uuid`（`gen_random_uuid()`）、ログ系は `bigint identity`。金額は円単位の `numeric(14,0)`、数量は `numeric(10,1)`。時刻は `timestamptz`（表示は JST）。
> 共通: すべての業務テーブルに `created_at timestamptz not null default now()` と `created_by uuid not null references staff_accounts`（システム処理はシステム利用者）を持つ。表では省略する。
> 共通の RLS: `app_user` は SELECT のみ（RLS で絞る）。書込みは RPC だけ。UPDATE・DELETE の権限は与えない（[04-security](../architecture/04-security-and-permissions.md) §4）。
> 保管: 特記がなければ 7年オンライン、期限後は承認を得て削除または匿名化（ADR-010）。

## 1. 列挙型

| 型 | 値 | LAB 2 との違い |
|---|---|---|
| `app_role` | intake, judge, trade, trade_manager, delivery, participant_admin, settlement, settlement_manager, settlement_head, rule_admin, rule_approver, sys_admin, auditor | settlement_head・auditor を追加 |
| `participant_kind` | wholesaler, middleman, buyer_participant, buyer | 同じ |
| `qualification_basis` | market_registration, permit（許可）, participation_approval（承認）, site_registration | 旧 `participation_basis`。`approval` を改名 |
| `qualification_status` | active, suspended, expired, under_review, revoked | 旧 `participant_status`＋revoked |
| `business_day_status` | open, closed | LAB 2 は text＋CHECK |
| `lot_status` | received, evaluated, on_sale, sold_out, delivered | delivered（FIG-011 の引渡し完了）を追加 |
| `deal_type` | aitai, seri | 同じ |
| `trade_status` | pending, confirmed, cancelled | under_correction を削除（実効状態ビューで表す） |
| `correction_status` | pending, info_requested, approved, rejected, withdrawn | info_requested・withdrawn を追加 |
| `delivery_status` | done, exception, hold, released | released を追加 |
| `rule_status` | draft, approved, withdrawn | rolled_back を廃止（ロールバックは新しい版） |
| `staff_status` / `device_status` | active, suspended, locked, retired ／ active, revoked | 新規 |

---

## 2. 主要テーブル

### 2.1 staff_accounts（社内利用者）— 旧 profiles

| 列 | 型 | NULL | 既定 | 制約・備考 |
|---|---|---|---|---|
| id | uuid | × | gen_random_uuid() | PK |
| idp_subject | text | ○ | | UK。IdP の subject。システム利用者は null |
| staff_code | text | × | | UK。PIN 切替で入力する職員コード |
| email / display_name | text | × | | IdP から同期 |
| wholesaler_id | uuid | ○ | | FK participants。null は市場運営（全社参照）【Q14】 |
| status | staff_status | × | 'active' | |
| pin_hash | text | ○ | | PIN の一方向ハッシュ。現場ロールのみ |
| failed_attempts / locked_until | int / timestamptz | × / ○ | 0 / | 5回で15分ロック |
| is_system | boolean | × | false | バッチ・移行の実行者 |

索引: idp_subject、staff_code。RLS: 本人の行と sys_admin。

### 2.2 staff_role_assignments（ロール付与履歴）

| 列 | 型 | NULL | 制約・備考 |
|---|---|---|---|
| id | uuid | × | PK |
| staff_id | uuid | × | FK staff_accounts |
| role | app_role | × | |
| granted_by / granted_at | uuid / timestamptz | × | FK。sys_admin の付与は2人目の承認が必要 |
| revoked_by / revoked_at | uuid / timestamptz | ○ | null の間が有効 |
| reason | text | × | |

制約: 部分 UK `(staff_id, role) where revoked_at is null`。`has_role(r)` はこの表を参照する。

### 2.3 participants（参加者）

| 列 | 型 | NULL | 制約・備考 |
|---|---|---|---|
| id | uuid | × | PK |
| code | text | × | UK。業務キー（08-05） |
| kind | participant_kind | × | UK `(id, kind)`（資格・参加上限の複合 FK 用） |
| name | text | × | |
| is_individual | boolean | × | 個人事業主か（APPI、Q23） |

連絡先・有効期間・状態・参加上限・支払条件はこの表に持たない（別表）。

### 2.4 participant_qualifications（参加根拠：市場登録・許可・承認・取引地点登録）

| 列 | 型 | NULL | 制約・備考 |
|---|---|---|---|
| id | uuid | × | PK |
| participant_id, kind | uuid, participant_kind | × | 複合 FK → participants(id, kind) |
| basis | qualification_basis | × | CHECK: wholesaler=market_registration、middleman=permit、buyer_participant=participation_approval、buyer=site_registration |
| basis_no | text | ○ | 許可番号・承認番号など |
| issued_by | text | ○ | 付与者 |
| valid_from / valid_to | date | × / ○ | CHECK valid_to ≥ valid_from |
| status | qualification_status | × | 遷移は RPC（種別ごとの解除条件、FIG-004・FIG-010） |
| superseded_by | uuid | ○ | 更新後の行 |

制約: 排他制約 `EXCLUDE USING gist (participant_id WITH =, daterange(valid_from, valid_to, '[]') WITH &&) WHERE (status <> 'revoked' AND superseded_by IS NULL)`。索引: (participant_id, valid_from)。RLS: 社内ロール全員が参照。

### 2.5 participant_trade_limits（参加上限）

| 列 | 型 | NULL | 制約・備考 |
|---|---|---|---|
| id | uuid | × | PK |
| participant_id, kind | uuid, participant_kind | × | 複合 FK。CHECK kind = 'buyer_participant' |
| limit_type | text | × | 'daily_amount'（Q22 前提）。件数・数量は回答次第で追加 |
| limit_value | numeric(14,0) | × | > 0 |
| effective_from / effective_to | date | × / ○ | 期間重複は排他制約で禁止 |

### 2.6 business_days（業務日）と market_calendar

| 列 | 型 | NULL | 制約・備考 |
|---|---|---|---|
| business_date | date | × | PK。FK market_calendar（is_market_day = true の日だけ） |
| status | business_day_status | × | 'open' |
| opened_at | timestamptz | × | 01:30 のバッチが作成 |
| closed_by / closed_at | uuid / timestamptz | ○ | |

`market_calendar(calendar_date PK, is_market_day, note, registered_by)`。締め・解除の経緯は `business_day_lock_events`。

### 2.7 lots（ロット）

| 列 | 型 | NULL | 制約・備考 |
|---|---|---|---|
| id | uuid | × | PK |
| lot_code | text | × | UK。`L-YYYYMMDD-NNN`、業務日ロック下で採番 |
| temp_code | text | ○ | 端末の仮番号 |
| client_op_id | uuid | ○ | UK。オフライン同期の冪等キー |
| business_date | date | × | FK business_days |
| item_id / consignor_id | uuid | × | FK items / consignors（LAB 2 は自由入力） |
| wholesaler_id | uuid | × | FK participants（kind = wholesaler を RPC で確認） |
| quantity | numeric(10,1) | × | CHECK > 0 |
| unit | text | × | 品目マスタの単位 |
| available_qty | numeric(10,1) | × | CHECK 0 ≤ available_qty ≤ quantity。変更は必ず `lot_quantity_movements` と同時 |
| status | lot_status | × | 'received' |
| device_id / recorded_at_device | uuid / timestamptz | ○ | オフライン記録の端末と時刻 |

索引: (business_date, status)、wholesaler_id。

### 2.8 trades（取引：相対・せり）

| 列 | 型 | NULL | 制約・備考 |
|---|---|---|---|
| id | uuid | × | PK |
| trade_code | text | × | UK。`T-YYYYMMDD-NNNN` |
| business_date | date | × | FK business_days |
| deal_type | deal_type | × | |
| lot_id | uuid | × | FK lots |
| seller_id / buyer_id | uuid | × | FK participants。CHECK seller_id <> buyer_id |
| buyer_qualification_id | uuid | × | FK participant_qualifications。判定に使った資格 |
| quantity / unit_price / amount | numeric | × | CHECK > 0 / ≥ 0 / = round(quantity×unit_price)。**確定後は不変**（トリガー） |
| tax_amount | numeric(14,0) | × | 税区分は品目から【N-01】 |
| payment_due_date | date | ○ | 確定時に支払条件の版から設定 |
| status | trade_status | × | 'pending'。遷移は pending→confirmed／cancelled、confirmed→cancelled（未締めの取消のみ） |
| decided_by / decided_at | uuid / timestamptz | ○ | CHECK decided_by <> created_by |
| cancel_reason | text | ○ | 取消・却下時は必須 |

索引: (business_date, status)、(buyer_id, business_date)、lot_id。締め済み業務日の行は UPDATE・DELETE 不可（トリガー、例外経路なし）。

### 2.9 correction_requests / correction_approvals（訂正申請・承認）— 旧 trade_corrections

| 列 | 型 | NULL | 制約・備考 |
|---|---|---|---|
| id / request_code | uuid / text | × | PK / UK |
| target_type / target_id | text / uuid | × | trade・delivery・payment |
| target_business_date | date | × | |
| required_levels | int | × | 申請時に締め済みなら 2、未締めなら 1（Q10 前提） |
| reason_code / reason | text | × | FK reason_codes |
| before_values / after_values | jsonb | × | |
| status | correction_status | × | 'pending' |
| requested_by | uuid | × | FK |

`correction_approvals(id, request_id FK, level, decision, decided_by, decided_at, note)`。UK (request_id, level)。RPC で decided_by が申請者・他段の承認者と別人であることを確認。証憑は `attachments`（精算・引渡しに影響する訂正は必須、FORM-CORR-01）。

### 2.10 trade_adjustments（反対仕訳・差分）

| 列 | 型 | NULL | 制約・備考 |
|---|---|---|---|
| id | uuid | × | PK |
| trade_id | uuid | × | FK trades |
| correction_request_id | uuid | × | FK。必ず申請に紐付く（FR-CORR-02） |
| adjustment_type | text | × | 'reversal'（反対仕訳）・'re_entry'（再計上） |
| quantity_delta / amount_delta / tax_delta | numeric | × | reversal は元の値の符号反転 |
| posted_business_date | date | × | FK business_days。承認時に開いている業務日 |

INSERT のみ。`trade_effective_v` = trades＋調整の合計＋申請状態（更正中・訂正済み・取消済み）。

### 2.11 deliveries（引渡し）

| 列 | 型 | NULL | 制約・備考 |
|---|---|---|---|
| id | uuid | × | PK |
| trade_id / seq | uuid / int | × | UK (trade_id, seq) |
| business_date | date | × | FK business_days（LAB 2 にない） |
| quantity | numeric(10,1) | × | CHECK > 0。例外以外の累計 ≤ 取引の実効数量（RPC） |
| status | delivery_status | × | |
| exception_reason_code | text | ○ | FK reason_codes。status = exception のとき必須 |
| client_op_id | uuid | ○ | UK |
| device_id / handed_over_at | uuid / timestamptz | ○ | |
| released_by / released_at / release_reason | | ○ | 保留解除（participant_admin） |

索引: trade_id、(business_date, status)。

### 2.12 payment_records / payment_allocations（入金）— 旧 payments

`payment_records(id, participant_id, paid_date, amount, source, import_batch_id, status)`：追記のみ。誤りは訂正申請で `status = voided`＋再登録。
`payment_allocations(id, payment_id, trade_id, amount)`：取引への配分。取引ごとの配分合計 ≤ 取引の実効金額（RPC）。
「取引の入金日」= 配分合計が実効金額に達した日（部分入金の扱いは【Q02・Q03】）。索引: (trade_id)、(participant_id, paid_date)。

### 2.13 rule_versions（規程版）

| 列 | 型 | NULL | 制約・備考 |
|---|---|---|---|
| id | uuid | × | PK |
| rule_type / version_no | text / int | × | UK (rule_type, version_no)。採番はトリガー |
| effective_from | date | × | 承認時に ≥ 翌業務日 |
| parameters | jsonb | × | rule_type ごとの JSON スキーマ（料率の段階、税係数 1.10 など） |
| status | rule_status | × | 'draft'。承認後は parameters・effective_from を凍結 |
| rollback_of_version_id | uuid | ○ | FK rule_versions |
| approved_by / approved_at | uuid / timestamptz | ○ | CHECK approved_by <> created_by |

### 2.14 incentive_runs / incentive_results / incentive_result_lines（完納奨励金）

`incentive_runs(id, period_code FK, rule_version_id FK, status, requested_by, calculated_at, confirmed_by, confirmed_at, input_hash)`。CHECK confirmed_by <> requested_by。確定は期間内で1件だけ（部分 UK `(period_code) where status = 'confirmed'`）。
`incentive_results(id, run_id, participant_id, eligible_amount, rate, tax_factor, incentive_amount, trade_count, late_count, unpaid_count)`。UK (run_id, participant_id)。
`incentive_result_lines(id, result_id, trade_id, amount, due_date, paid_date, is_late)`。確定済み run の行は不変（トリガー）。

### 2.15 audit_logs（監査ログ）

| 列 | 型 | NULL | 制約・備考 |
|---|---|---|---|
| id | bigint | × | PK（identity） |
| at | timestamptz | × | パーティションキー（月別） |
| actor_staff_id | uuid | × | LAB 2 は null になり得た |
| device_id / request_id | uuid | ○ | |
| operation / reason | text | × / ○ | RPC が `SET LOCAL app.operation / app.reason` |
| table_name / record_id / action | text | × | |
| business_date / participant_id / trade_code | | ○ | 検索用（FR-AUDIT-02） |
| before_values / after_values | jsonb | ○ | |

索引: (table_name, record_id)、(business_date)、(participant_id, at)、(trade_code)、(operation, at)。RLS: sys_admin・auditor・settlement_head。UPDATE・DELETE はどのロールにも与えない。

---

## 3. その他のテーブル

| テーブル | 目的 | 主要列 | 保管 |
|---|---|---|---|
| shared_devices | 共用タブレットの登録と同期状況 | device_code UK、token_hash、location、status、pending_ops_count（端末が報告した送信待ち件数）、pending_oldest_business_date、last_sync_at（ADR-008 決定 8） | 廃止後も7年 |
| security_events | ログイン失敗・ロック・権限外アクセス・締め済み日への変更の試み | at、event_type、staff_id、device_id、ip、detail | 7年 |
| personal_data_access_logs | 連絡先の閲覧記録（APPI） | at、staff_id、participant_id、purpose | 7年 |
| qualification_status_history | 資格の状態変更履歴 | qualification_id、from/to、reason、release_condition、changed_by | 7年 |
| participant_payment_terms | 支払条件（日数）の版 | participant_id、terms_days、effective_from/to | 7年 |
| participant_contacts | 連絡先（個人情報） | contact_name、phone、email、address、usage_suspended、anonymized_at | 7年後に匿名化 |
| appi_requests | 本人からの開示・訂正・利用停止・削除の請求 | request_type、received_on、due_on、status、handled_by | 7年 |
| business_day_lock_events | 締め・締め解除の申請と承認 | business_date、action、reason、actor | 7年 |
| items / consignors / reason_codes | 品目・荷主／船・理由コードのマスタ | code UK、name、active | 無期限（無効化のみ） |
| lot_evaluations | 評価結果（人の判定の記録） | lot_id、freshness、grade、evaluated_by、supersedes_id | 7年 |
| lot_quantity_movements | ロット数量の増減台帳（BR-LOT-02） | lot_id、movement_type、quantity_delta、ref_type、ref_id | 7年 |
| seri_results | せり結果の明細 | trade_id PK、auctioned_at、form_no、confirmed_by | 7年 |
| eligibility_checks | 参加資格の判定記録（取引・承認・引渡し・解除・訂正） | participant_id、qualification_id、check_point、result、reason | 7年 |
| sync_conflicts | オフライン同期で受け付けられなかった操作 | client_op_id、op_type、conflict_type、payload、status | 7年 |
| daily_reconciliations | 日次照合表（締め時に確定） | business_date UK、totals、diff_count、status | 7年 |
| reconciliation_gap_notes | 差異のある取引ごとの差異メモ（締めの前提） | business_date FK、trade_id FK、note、noted_by、noted_at。UK (business_date, trade_id) | 7年 |
| disputes | 紛争（FR-SETTLE-03） | dispute_code、trade_id、cause_code、owner、due_on、status、result | 7年 |
| payment_import_batches | 入金 CSV の取込単位 | file_sha256 UK、row_count、error_count | 7年 |
| attachments | 証憑・帳票ファイルのメタデータ | owner_type/id、storage_key、sha256、retention_class、storage_tier | 区分による（ADR-010） |
| incentive_periods | 奨励金の算定期間とロック | period_code PK、start/end、status、locked_by | 7年 |
| incentive_adjustments | ロック後の差額（次期計上） | source_period、applied_period、trade_adjustment_id、amount_delta | 7年 |
| accounting_export_batches / accounting_export_lines | 会計 CSV の出力単位と行 | batch_code UK、sha256、status（generated・held・sent・voided）、scheduled_send_at、sent_at ／ participant_id、total、tax、line_status | 7年 |
| notifications / notification_settings | 通知の outbox と設定 | idempotency_key UK、status、attempts ／ event_type UK、recipients | 3年（【要確認】） |
| job_runs | バッチの実行記録 | job_name、business_date、status、error | 3年（【要確認】） |
| migration_batches / legacy_id_map | 移行の実行単位と旧キーの対応 | wave、rehearsal_no、counts ／ (entity, legacy_key) PK、new_id | 本番移行の受入後もプロジェクト保管方針に従う |
