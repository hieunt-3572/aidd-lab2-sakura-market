# ADR 一覧（Architecture Decision Records）

> 対象: 桜水産市場 取引管理システム／LAB 4 詳細設計 ／ 日付: 2026-12-19
> 書式: ステータス、日付、コンテキスト、決定、検討した代替案（採用しない理由）、結果・トレードオフ、関連（RFP の要件ID・確認事項）
> ステータスはすべて「提案中」。G2（設計承認）のレビューで「承認」に変える。前提にした確認事項の回答が前提と異なる場合は、その ADR を改訂する。

| No | 決定 | 主な根拠 | 前提にした確認事項 | プロトタイプからの変化 |
|---|---|---|---|---|
| [ADR-001](ADR-001-production-platform-domestic-cloud-containers.md) | 本番は国内リージョンのクラウドにコンテナ＋マネージド PostgreSQL。Vercel＋Supabase はデモ用に限定 | NFR-AVL-01/03、DR-RET-01、04-06 | Q11、Q17 | 変更 |
| [ADR-002](ADR-002-authentication-oidc-idp-mfa-and-shared-tablet-pin.md) | 認証は OIDC IdP、管理・承認ロールに MFA、共用タブレットは端末登録＋PIN 切替 | NFR-SEC-01/03、FR-IAM-01/02 | Q01、Q13 | 変更 |
| [ADR-003](ADR-003-permission-model-rbac-and-participant-eligibility.md) | 社内ロール（RBAC）と参加資格（許可／承認）を別の軸で持つ。資格を上書きする権限は作らない | 12-06、02-08、BR-PERM-01 | Q09、Q14、Q22 | 拡張 |
| [ADR-004](ADR-004-business-rules-enforced-in-database.md) | 業務ルールは DB（RPC＋RLS＋トリガー）で強制。アプリにテーブル書込み権限を与えない | BR-CLOSE-01、FR-CORR-03 | — | 継続・徹底 |
| [ADR-005](ADR-005-closed-day-lock-and-correction-by-reversal.md) | 締め済み日は例外なく不変。訂正は反対仕訳・差分の行を追加 | FR-CORR-01〜03、B.4 | Q10 | 変更（上書き → 反対仕訳） |
| [ADR-006](ADR-006-concurrency-advisory-lock-per-business-day.md) | 業務日単位のアドバイザリロックで採番・参加上限・締めを直列化 | FIG-LOAD-01、TBL-ACTOR-01 | Q22 | 継続 |
| [ADR-007](ADR-007-rule-versioning-with-effective-dates.md) | 規程は発効日つきの版。ロールバックは新しい版。年4回まで | GOV-RULE-01、NFR-OPS-02 | Q04、Q19 | 変更 |
| [ADR-008](ADR-008-offline-scope-reception-and-delivery-only.md) | オフラインはロット受付と引渡し記録だけ。冪等キーで同期 | NFR-AVL-02、09-04 | Q12 | 追加 |
| [ADR-009](ADR-009-accounting-integration-by-csv-after-close.md) | 会計連携は締め後の日次 CSV。再出力は同一内容 | IF-ACC-01、DR-SETTLE-01 | Q11 | 追加 |
| [ADR-010](ADR-010-data-retention-7-years-and-archive.md) | 業務データ7年オンライン、証憑3年後 cold、物理削除は承認制 | DR-RET-01、B.7 | Q21、Q23 | 追加 |
| [ADR-011](ADR-011-business-date-jst-and-market-calendar.md) | 業務日は JST 02:00 起点、開場日は市場カレンダー | B.4、BR-INC-01 | Q15 | 変更 |
| [ADR-012](ADR-012-incentive-calculation-batch-and-locked-results.md) | 奨励金はバッチで計算、人が確定して不変、確定後の差額は次期へ | BR-INC-01、FR-INC-03 | Q02、Q03 | 変更 |

## ADR どうしの関係

```mermaid
flowchart LR
  A1["ADR-001 基盤"] --> A2["ADR-002 認証"]
  A1 --> A4["ADR-004 DB でルール実施"]
  A4 --> A3["ADR-003 権限2軸"]
  A4 --> A5["ADR-005 締めロック・反対仕訳"]
  A4 --> A6["ADR-006 業務日ロック"]
  A11["ADR-011 業務日"] --> A5
  A11 --> A12["ADR-012 奨励金"]
  A7["ADR-007 規程版"] --> A12
  A5 --> A12
  A5 --> A9["ADR-009 会計 CSV"]
  A8["ADR-008 オフライン"] --> A3
  A10["ADR-010 保管"] --> A9
```

## 新規の確認事項（LAB 1 の Q01〜Q23 にないもの）

| No | 確認したいこと | 本設計の前提 | 関連 ADR |
|---|---|---|---|
| N-01 | 取引の消費税の扱い（生鮮食品の軽減税率か、品目ごとの税区分か、会計 CSV の税額の計算単位） | 品目マスタに税区分を持ち、取引ごとに税額を計算して保存する。税率は未確定 | ADR-009 |
| N-02 | 支払期日が休市日・金融機関の休業日に当たる場合の扱い | 期日はそのまま（繰り延べない）。猶予期間なしの規定（B.5）に合わせる | ADR-011 |
| N-03 | せりの落札者を仲卸・売買参加者に限る運用でよいか | 限る（プロトタイプと同じ） | ADR-003 |
| N-04 | 同期競合の解消、不足荷受けの確定を誰が行うか（現場の責任者ロールが必要か） | 受付・配送の各ロールで解消し、記録を残す。責任者ロールは回答後に追加 | ADR-008 |
| N-05 | 保管期間（7年）の起算点と、期限後の削除・匿名化の承認者 | 起算は取引の業務日、承認はシステム管理者＋照合部門長 | ADR-010 |
