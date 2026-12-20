# 03 — プロトタイプ（LAB 2）と本設計の差分

> 対象: 桜水産市場 取引管理システム／LAB 4 詳細設計 ／ 日付: 2026-12-19
> 比較の基準: LAB 2 で **実際に作成した** テーブル（`supabase/migrations/` の4ファイル）。`docs/database-tables.md` は参考にしたが、正本はマイグレーションとした（両者の不一致は §5）。

## 1. 確認方法

| 対象 | 確認した内容 |
|---|---|
| `20261219000000_market_core_schema.sql` | テーブル13、列挙型10、索引3、CHECK・UNIQUE 制約 |
| `20261219000100_market_rules_rls_and_rpc.sql` | 関数13、トリガー4＋監査トリガー11（動的作成）、RLS（参照12、書込み15）、列単位の権限 |
| `20261219000200_market_operation_rpcs.sql` | 関数8、トリガー1、書込みポリシー10件の削除、列単位権限の付け直し |
| `20261219000300_concurrency_and_correction_guards.sql` | 関数2の追加（lock_trade_day、assign_rule_version_no）、7関数の置き換え（create_trade、cancel_trade、request_correction、decide_correction、create_lot、close_business_day、record_payment。業務日ロック、検査の追加）、トリガー1 |
| `supabase/seed.sql` | 架空データ（作成者は null＝移行データ扱い、日曜以外を業務日、12/11 までを締め済み） |

最終的に残る RLS の書込みポリシーは5件: `profiles_admin_update`、`participants_admin_insert`、`participants_admin_update`、`deliveries_insert`、`rule_versions_insert`（このほか参照用の `audit_logs_read`）。それ以外の書込みは RPC か service role だけ。

## 2. LAB 2 の実テーブルと本設計の対応

| LAB 2 のテーブル | 主な列（実装） | 本設計での行き先 |
|---|---|---|
| profiles | id（→ auth.users）, email, display_name, roles app_role[] | staff_accounts＋staff_role_assignments |
| participants | code, kind, name, basis, basis_no, valid_from, valid_to, status, daily_limit, payment_terms_days, contact_name, phone | participants＋participant_qualifications＋participant_trade_limits＋participant_payment_terms＋participant_contacts |
| participant_status_history | participant_id, from/to_status, reason, changed_by | qualification_status_history |
| business_days | business_date, status text（open/closed）, closed_by, closed_at | business_days＋market_calendar＋business_day_lock_events |
| lots | lot_code, business_date, item, shipper, wholesaler_id, quantity, unit, available_qty, status | lots＋items＋consignors＋lot_quantity_movements |
| lot_evaluations | lot_id, freshness（A/B/C）, grade, note, evaluated_by | lot_evaluations |
| trades | trade_code, business_date, deal_type, lot_id, seller_id, buyer_id, quantity, unit_price, amount, status, created_by, decided_by, cancel_reason | trades＋seri_results＋trade_adjustments＋eligibility_checks |
| trade_corrections | trade_id, reason, before/after_values, status, requested_by, decided_by | correction_requests＋correction_approvals |
| deliveries | trade_id, seq, quantity, status, note, recorded_by, released_by, release_reason | deliveries＋sync_conflicts |
| payments | trade_id（UNIQUE）, paid_date, amount | payment_records＋payment_allocations＋payment_import_batches |
| rule_versions | version_no, effective_from, tiers, tax_factor, status, approved_by, rolled_back_by | rule_versions |
| incentive_results | participant_id, period, eligible_amount, rate, incentive_amount, trade_count, late_count, rule_version_id（UNIQUE participant_id, period） | incentive_periods＋incentive_runs＋incentive_results＋incentive_result_lines＋incentive_adjustments |
| audit_logs | at, actor, table_name, record_id, action, before/after_values | audit_logs（列を追加） |

## 3. 差分一覧

種類: **追加**＝プロトタイプにない、**変更**＝あるが作りを変える、**削除**＝本設計では使わない、**簡略化**＝プロトタイプで意図的に省いた（または本設計でも意図的に省く）。
LAB 5: ○＝LAB 5 でタスク化する、△＝確認事項の回答後にタスク化、×＝対応しない。

| No | 対象 | プロトタイプ（LAB 2）の実装 | 本設計 | 種類 | 理由 | LAB 5 |
|---|---|---|---|---|---|---|
| D01 | trades の数量・単価・金額 | `decide_correction` が承認時に **上書き**。変更前は trade_corrections と監査ログだけに残る | 確定後は不変。訂正は `trade_adjustments`（反対仕訳＋再計上）を追加 | 変更 | FR-CORR-02 の受入条件「承認後も元レコードはそのまま」を満たすため（ADR-005） | ○（最優先） |
| D02 | 締め済み日のトリガー | `trades_closed_day_lock` はセッション変数 `app.controlled_correction` で通過できる | 例外経路なし。締め済み日の行は UPDATE・DELETE 不可 | 変更 | 抜け道をなくす。D01 で上書きが不要になるため可能になる | ○ |
| D03 | trades.status の `under_correction` | 申請時に取引行を更新して状態を変える | 列から削除し、申請状態から `trade_effective_v` で導く | 削除 | 締め済み行への UPDATE を不要にするため | ○ |
| D04 | trade_corrections | 1段階承認（settlement_manager）、取引の数量・単価だけ、証憑なし、結果は承認／却下だけ | `correction_requests`＋`correction_approvals`。締め済みは2段、対象は取引・引渡し・入金、証憑、「追加情報の要求」 | 変更 | FORM-CORR-01、Q10 前提 | ○ |
| D05 | 締め済み日への変更の試みの記録 | 例外で巻き戻るため記録が残らない | API が `security_events` に記録。DB は権限＋トリガーで遮断 | 追加 | FR-CORR-03「試行はすべてログが残ること」 | ○ |
| D06 | participants の参加根拠・有効期間・状態 | 参加者1行に basis・valid_from/to・status。更新は上書き。`valid_from` は列権限で直接更新でき、履歴が残らない | `participant_qualifications` に分離。更新は新しい行、期間の重複は排他制約で禁止 | 変更 | 取引日に有効だった資格を後から示すため（BR-PERM-01、ADR-003） | ○ |
| D07 | 列挙値 `approval` | 参加根拠の「承認」を `approval` と命名 | `participation_approval` に改名 | 変更 | 業務の承認（decide_*）と混同しないため | ○ |
| D08 | participants.daily_limit | 参加者の列。直接更新でき、履歴なし | `participant_trade_limits`（発効日つき、売買参加者のみを複合 FK で強制） | 変更 | 参加上限の変更履歴と、取引日時点の上限での判定（Q22） | ○ |
| D09 | participants.payment_terms_days | 参加者の列。支払期日は TS で「業務日＋日数」を都度計算 | `participant_payment_terms`（版）。期日は確定時に `trades.payment_due_date` へ保存 | 変更 | 条件変更で過去の期日が変わらないようにする（Q03） | △ Q03 |
| D10 | participants.contact_name, phone | 参加者の列。社内ロール全員が参照可 | `participant_contacts` に分離。RPC 経由で参照し閲覧を記録。利用停止・匿名化 | 変更 | APPI（09-06、Q23） | ○ |
| D11 | participant_status_history / change_participant_status | 参加者単位。どの状態からどの状態へも変更可。監査トリガーの対象外 | `qualification_status_history`（資格単位）。種別ごとの遷移表（FIG-004 の解除条件）を RPC で強制 | 変更 | FIG-004・FIG-010 の状態遷移と解除条件の違い | ○ |
| D12 | profiles.roles（配列） | 配列を直接更新（sys_admin、RLS）。付与者・期間・理由なし。自分の sys_admin 解除の防止は API だけ | `staff_role_assignments`。付与・剥奪は RPC、最後の sys_admin を外せないことを DB で確認 | 変更 | FR-IAM-02（変更前後・実行者・時刻） | ○ |
| D13 | profiles → auth.users、`handle_new_user`、`auth.uid()` | Supabase Auth に依存 | `staff_accounts.idp_subject`、招待による作成、`current_staff_id()` | 変更 | ADR-001・ADR-002（本番は Supabase を使わない） | ○ |
| D14 | アカウント状態・PIN・端末 | なし | `staff_accounts.status`・`pin_hash`、`shared_devices`、`security_events` | 追加 | NFR-SEC-03、F01-03、Q13 | △ Q13 |
| D15 | app_role | 11ロール。締めと訂正承認は settlement_manager | settlement_head（照合部門長）、auditor（内部監査）を追加 | 追加 | 2段承認・締め解除（Q10）、FR-AUDIT-02 | ○ |
| D16 | 卸売業者ごとの参照範囲 | 全社内ロールが全データを参照（`using (true)`） | `staff_accounts.wholesaler_id` による RLS | 追加 | Q14 前提（最大3社で共用） | △ Q14 |
| D17 | 業務日の決め方 | 東京の暦日（`tokyo_today()`）。RPC が任意の日付の業務日行を自動作成 | 02:00 起点の `current_business_date()`。業務日は市場カレンダーからバッチが作成し、RPC は作成しない | 変更 | B.4、Q15（ADR-011） | ○ |
| D18 | 市場カレンダー | なし（seed は日曜以外を業務日に） | `market_calendar` | 追加 | 休市日（SCR-A03） | ○ |
| D19 | 締め解除 | なし（締めは一方向） | `business_day_lock_events`、申請＋承認。会計 CSV 送信前（締めた日の 12:00 まで）に限る | 追加 | ROLE-SETTLEMENT の高感度操作「締め解除」、F08-02 | △ Q10 |
| D20 | close_business_day の前提 | 確認待ちの取引が0件か、だけ | ＋未解消の同期競合0件、端末が報告した送信待ち0件（`shared_devices.pending_ops_count`）、差異メモ入力済み（`reconciliation_gap_notes`）、日次照合表の作成済み。照合表を確定スナップショットにする | 変更 | FR-SETTLE-01/02 | ○ |
| D21 | 取引の業務日 | 未来日でなければ過去の未締め日にも登録可 | 当日の業務日のみ。前業務日の未締め分は取引責任者の権限で理由必須 | 変更 | 締め前の照合を崩さないため | ○ |
| D22 | lots.item / shipper / unit | 自由入力の文字列 | `items`・`consignors` マスタへの FK。単位は品目マスタ | 変更 | 業務キーの重複検出・帳票の集計（08-05、F15-02） | ○ |
| D23 | lots の仮番号・冪等キー | なし | `temp_code`、`client_op_id`（UK）、端末・端末時刻 | 追加 | オフライン受付（NFR-AVL-02、ADR-008） | ○ |
| D24 | ロット数量の履歴 | `available_qty` を直接増減。履歴は監査ログのみ | `lot_quantity_movements` 台帳と同時に更新 | 追加 | BR-LOT-02「調整履歴を追跡」 | ○ |
| D25 | lot_status | received, evaluated, on_sale, sold_out | ＋delivered（FIG-011 の引渡し完了） | 変更 | FIG-011 との対応 | ○ |
| D26 | ロット属性の修正 | 列権限（item, shipper, unit, status）は残るが UPDATE ポリシーが削除済みで、実際は誰も更新できない | RPC `update_lot_attributes`（理由必須、締め済みは訂正フロー） | 追加 | FR-LOT-04、SCR-205。死んだ権限設定も削除 | ○ |
| D27 | lot_evaluations.freshness | CHECK で A/B/C 固定（仮の区分） | 区分は貴社の現行様式に合わせたコード表。評価の変更は新しい行（supersedes_id） | 簡略化（LAB 2） | 評価区分は未入手。ROLE-JUDGE の高感度操作に対応 | △ |
| D28 | せり結果 | trades に deal_type = seri として保存するだけ | `seri_results`（落札時刻、FORM-SERI-01 番号、確認者） | 追加 | FR-SERI-01/02 | ○ |
| D29 | 取引の税額・支払期日・判定根拠 | なし | `tax_amount`、`payment_due_date`、`buyer_qualification_id` | 追加 | IF-ACC-01（税）、BR-INC-01、BR-PERM-01 の証跡 | △ N-01 |
| D30 | 参加資格の判定記録 | 判定結果は保存しない。TS に同じ判定の複製 | `eligibility_checks`。判定は SQL に一本化 | 追加 | FIG-014・BR-PERM-01 の証跡、二重管理の解消（ADR-003） | ○ |
| D31 | 引渡しの資格再確認 | INSERT トリガー。判定日は東京の暦日 | RPC `record_delivery`、判定日は業務日、結果を記録 | 変更 | 同期の結果コードを返すため、業務日で揃えるため | ○ |
| D32 | deliveries の業務日・オフライン列 | なし | `business_date`、`client_op_id`、`device_id`、`handed_over_at` | 追加 | 日次照合（FR-SETTLE-01）、ADR-008 | ○ |
| D33 | 引渡しの例外理由・保留解除の状態 | 理由は自由記述の note。解除で status を done に戻す | `reason_codes`（引渡し例外：不足・破損・過剰・返品。一部取消は理由ではなく訂正申請で行う処理）、証憑、`released` 状態 | 変更 | FR-DEL-03、解除と通常完了を区別 | ○ |
| D34 | 取引単位の引渡し状態 | なし（画面で都度計算） | `trade_delivery_status_v`（待機中・引渡し中・完了・例外・保留） | 追加 | FR-DEL-01、BR-DEL-03 | ○ |
| D35 | 同期競合 | なし | `sync_conflicts` | 追加 | F15-05、SCR-A07 | ○ |
| D36 | payments | 取引1件に1行、金額は常に取引額。再登録は **入金日を上書き**（upsert）。訂正で取引額が変わっても入金額は古いまま | `payment_records`（追記のみ）＋`payment_allocations`＋取込バッチ | 変更 | 期日判定の根拠を上書きしない。部分入金・一括入金（Q02） | △ Q02 |
| D37 | 日次照合表 | 画面で都度集計。保存しない | `daily_reconciliations`（締め時に確定） | 追加 | FR-SETTLE-01、RPT-05 | ○ |
| D38 | 紛争 | なし | `disputes` | 追加 | FR-SETTLE-03、SCR-503 | ○ |
| D39 | rule_versions のロールバック | 状態を rolled_back にするだけ。奨励金未確定の過去期間の適用版が遡って変わり得る | ロールバックは新しい版。発効後の取り下げは不可 | 変更 | GOV-RULE-01、04-06（ADR-007） | ○ |
| D40 | rule_versions の内容・上限 | tiers と tax_factor の2項目、JSON の検証なし。年4回の上限なし | `rule_type`＋`parameters`（JSON スキーマ検証）、年度4件の上限 | 変更 | GOV-RULE-01、Q04 | ○ |
| D41 | incentive_results | (participant_id, period) で upsert。再計算で上書き。service role で書くため監査ログの実行者が null | `incentive_runs`（計算→確定、起票≠確定）、明細、確定後は不変 | 変更 | FR-INC-03、FR-AUDIT-03（ADR-012） | ○ |
| D42 | ロック後の差額 | なし（SCR-603 は範囲外） | `incentive_periods`、`incentive_adjustments` | 追加 | INC-EDGE-02、FR-INC-03 | △ Q03 |
| D43 | audit_logs | 実行者は null になり得る（seed・service role）。操作名・理由・業務日・参加者の列がない。パーティションなし | 実行者必須、操作名・理由・検索列、月別パーティション、日次で書換え不可の保管 | 変更 | FR-AUDIT-01/02、B.7、DR-RET-01 | ○ |
| D44 | テーブルへの直接書込み | 参加者の INSERT・UPDATE、ロールの UPDATE、規程版の INSERT、引渡しの INSERT が RLS で可能 | すべて RPC 経由。`app_user` に書込み権限なし | 変更 | ADR-004（理由・監査を必ず通す） | ○ |
| D45 | ブラウザから DB への経路 | PostgREST で SELECT・RPC を直接呼べる | DB はアプリとバッチからのみ | 変更 | ADR-001、公開面の縮小 | ○ |
| D46 | 証憑ファイル | なし | `attachments`（保管区分・ティア） | 追加 | TBL-ATTACH-01、DR-IMAGE-01 | ○ |
| D47 | 会計 CSV | なし | `accounting_export_batches`・`lines` | 追加 | IF-ACC-01（ADR-009） | △ Q11 |
| D48 | 通知 | なし | `notifications`（outbox）、`notification_settings` | 追加 | FR-NOTIFY-01〜03 | ○ |
| D49 | APPI | なし | `appi_requests`、`personal_data_access_logs` | 追加 | 09-06、SCR-104 | △ Q23 |
| D50 | 運用・移行 | なし（seed は作成者 null） | `job_runs`、`migration_batches`、`legacy_id_map`、移行用システム利用者 | 追加 | NFR-OPS-01、MIG-01〜04 | △ Q06 |
| D51 | 取引の「下書き」状態 | なし | なし（画面の入力中状態として扱う） | 簡略化（本設計でも） | ピーク帯の入力速度を優先。FIG-012 の下書きは端末側で保持 | × |
| D52 | 入金の銀行明細連携 | なし | なし | 簡略化（範囲外） | SCOPE-OUT-05 | × |

## 4. プロトタイプから維持するもの

| 対象 | 内容 | 理由 |
|---|---|---|
| 種別と参加根拠の組合せの強制 | CHECK 制約（本設計では資格テーブルの複合 FK＋CHECK に移す） | 12-06 の不適合を DB で防ぐ |
| 起票者 ≠ 承認者 | CHECK＋RPC（取引・訂正・規程） | FIG-012、GOV-RULE-01 |
| 業務日単位のアドバイザリロック | `lock_trade_day` | 採番と参加上限の正しさを DB テストで確認済み（ADR-006） |
| 引渡しの数量上限と例外の扱い | 例外は累計に含めない | プロトタイプで検証済み（ai-fix-log #5） |
| せりの落札者の種別制限 | トリガー | 前提として維持【N-03】 |
| 規程版の凍結と翌日以降の発効 | トリガー＋RPC | GOV-RULE-01 |
| 金額は円単位の numeric、奨励金は整数演算の切捨て | 型と TS 純関数 | 浮動小数点の誤差を避ける（ai-fix-log #17） |
| ロールを利用者メタデータから取らない | 招待時に権限なしで作成 | 自己昇格の防止（ai-fix-log #1） |

## 5. `docs/database-tables.md` とマイグレーションの不一致

`docs/database-tables.md`（LAB 2 の説明資料）は修正していない。以下は LAB 2 側の修正候補として記録する。

| No | 資料の記載 | マイグレーションの実際 | 影響 |
|---|---|---|---|
| M1 | ER 図で profiles の関連は `trades`（created_by／decided_by）だけ | profiles は 10テーブル・15列から参照される（trades.created_by／decided_by、lots.created_by、lot_evaluations.evaluated_by、trade_corrections.requested_by／decided_by、deliveries.recorded_by／released_by、payments.recorded_by、rule_versions.created_by／approved_by／rolled_back_by、incentive_results.computed_by、business_days.closed_by、participant_status_history.changed_by） | 実行者の追跡範囲が図から読めない |
| M2 | ER 図に audit_logs がない（表にはある） | audit_logs は外部キーなしで存在 | 図だけ見ると監査の仕組みが抜ける |
| M3 | profiles と auth.users の関係が図にない | `profiles.id` は `auth.users(id)` を参照（on delete cascade） | Supabase Auth への依存が図から見えない（本設計の D13） |
| M4 | `profiles ||--o{ trades`（必ず1人の作成者） | `trades.created_by` は null 可。seed の取引は作成者 null | カーディナリティは `|o--o{` が正しい |
| M5 | audit_logs は「mọi thay đổi（すべての変更）」を記録 | 監査トリガーは11テーブルだけ。participant_status_history は対象外。service role・seed の書込みは actor が null | 記載が実装より広い（本設計の D43） |
| M6 | business_days は「締めた日の取引をロック（トリガー）」 | トリガーは trades だけ。lots は `create_lot` 内の確認、lot_evaluations・deliveries は業務日でロックされない（deliveries は業務日の列自体がない） | ロック範囲が資料より狭い（本設計の D02、D32） |
| M7 | payments は「1取引1回、全額」 | 加えて、再登録時に入金日を **上書き** する（upsert）。訂正で取引額が変わっても入金額は更新されない | 期日判定の根拠が変わり得ることが資料にない（D36） |
| M8 | trade_corrections は before/after を保存 | 正しいが、承認時に trades 本体の値は上書きされる | 「履歴を残す」と読めるが、元レコードは保持されない（D01） |

## 6. 自己点検

- LAB 2 の13テーブルはすべて §2 の対応表にあり、[01-er-diagram](01-er-diagram.md) §0 の対応表と各領域の図に行き先のテーブルがある。
- 差分 D01〜D52 の内訳: 種類は 追加23・変更25・削除1・簡略化3。LAB 5 は ○39件（タスク化）、△11件（確認事項の回答後にタスク化）、×2件。
- 本設計の49テーブルは [01-er-diagram](01-er-diagram.md) の各領域の図と [02-table-definitions](02-table-definitions.md) の両方に載っている。

## プロトタイプでの対応状況（2026-12-20 追記）

PL の判断により、LAB 2 提出前に D01・D02 をプロトタイプで対応した（migration `20261220000000_correction_by_reversal.sql`。トリガーと RPC を同時に適用するため1ファイル）。

| No | 対応内容 | 本設計との残差 |
|---|---|---|
| D01 | 承認時に `trade_adjustments` へ反対仕訳（現在の実効値のマイナス）と再計上の2行を追加。`trades` の数量・単価・金額はトリガーで変更不可。引渡し・入金・参加上限・取消・画面はすべて実効値（`effective_quantity` / `effective_unit_price` / `effective_amount`）を使う。計上日は承認時点で開いている最新の業務日（FK＋トリガーで締め済み日・存在しない日への計上を拒否、開いている日がなければ承認不可、締め処理と同じ日次ロックを取る）。日次照合は「当日計上＋当日計上の訂正調整」で表示し、締め済み日の集計は変わらない | 税額の差分（`tax_delta`）なし。承認は1段のまま（D04）。入金後の訂正は自動で再照合せず、取引詳細・入金画面に差額を表示するだけ |
| D02 | セッション変数 `app.controlled_correction` による抜け道を削除。締め済み日の取引は INSERT・DELETE・値の UPDATE をすべて遮断 | 状態フラグ `confirmed ↔ under_correction` の更新だけは締め済み日でも許可（D03 で状態を列から外すまでの暫定） |

検証: 独立レビュー（7.5/10、指摘 D1・D2・C3〜C6 を修正）、DB テスト 21 群（反対仕訳・実効値・抜け道なし・調整行の変更不可・参加上限・取消・入金・引渡し上限を追加。意図的に旧ロジックへ戻した5種類の変更はすべてテストが失敗することを確認）、HTTP スモーク 65/65、単体テスト 64/64（日次照合の集計で取消取引を二重計上しないことを含む）。

