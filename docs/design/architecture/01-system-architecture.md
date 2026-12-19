# 01 — システムアーキテクチャ（本番目標構成）

> 対象: 桜水産市場 取引管理システム（Product A）／LAB 4 詳細設計
> 入力: LAB 1 提案書（`lab-1-proposal/`）、RFP 第1.0版（PRODUCT-A-RFP-JA-V1.0-RC7）、LAB 2 プロトタイプ（本リポジトリ）
> 出力先: LAB 5 タスク分解。決定の根拠は [ADR 一覧](../adr/00-index.md)、データ構造は [ER 図](../database/01-er-diagram.md)
> 日付: 2026-12-19 ／ 作成: Sun* Asterisk

---

## 1. 設計方針

| # | 方針 | 根拠 |
|---|---|---|
| P1 | 主業務は **相対取引**（取引額の約9割）。せりは人が確定した最終結果を記録するだけの補助業務 | RFP 12-06、FIG-009、FR-SERI-01 |
| P2 | **判断は人が行い、システムは記録する**。鮮度判定・符丁の自動認識はしない | CAP-HUMAN-01、SCOPE-OUT-01/02 |
| P3 | 業務ルールは **データベースで強制する**（RPC＋RLS＋トリガー）。画面や API を経由しない書き込みでもルールを破れない | [ADR-004](../adr/ADR-004-business-rules-enforced-in-database.md) |
| P4 | **履歴を上書きしない**。確定後の変更は訂正申請→承認→反対仕訳／差分の行追加のみ | FR-CORR-02、B.4、[ADR-005](../adr/ADR-005-closed-day-lock-and-correction-by-reversal.md) |
| P5 | 権限は **2つの独立した軸**：社内スタッフの操作権限（RBAC）と、取引相手の参加資格（許可／承認） | RFP 02-08、12-06、[ADR-003](../adr/ADR-003-permission-model-rbac-and-participant-eligibility.md) |
| P6 | 時刻判定はすべて **業務日（JST、02:00 起点）と市場カレンダー** で行い、システム日付は使わない | B.4、BR-INC-01、[ADR-011](../adr/ADR-011-business-date-jst-and-market-calendar.md) |
| P7 | 規程・料率は **版と発効日** で管理し、確定済みの結果を遡って変えない | GOV-RULE-01、NFR-OPS-02、[ADR-007](../adr/ADR-007-rule-versioning-with-effective-dates.md) |

---

## 2. システムコンテキスト

外部の参加者（仲卸・売買参加者・買出人・卸売業者）は **ログインしない**。メール通知を受け取るだけで、照会ポータルはオプション OPT-01 とする【要確認: Q01】。

```mermaid
flowchart LR
  subgraph USERS["社内利用者（約180アカウント、Q01 前提）"]
    FIELD["現場スタッフ<br/>受付・評価・配送<br/>共用タブレット"]
    TRADE["取引担当・取引責任者<br/>カウンター端末・事務所PC"]
    SETTLE["照合事務・照合責任者・照合部門長<br/>事務所PC"]
    RULE["ルール管理者・規程承認者"]
    ADMIN["システム管理者・参加者管理（市場運営）・内部監査"]
  end
  SYS(("桜水産市場<br/>取引管理システム"))
  PART["外部参加者<br/>仲卸・売買参加者・買出人<br/>メール受信のみ"]
  ACC["既存会計システム<br/>（財務部門）"]
  MAIL["メール配信サービス"]
  IDP["認証基盤 IdP<br/>OIDC・MFA"]
  LEGACY["現行スプレッドシート・参加者台帳<br/>（移行元、一時的）"]
  OPS["運用監視・オンコール"]

  FIELD --> SYS
  TRADE --> SYS
  SETTLE --> SYS
  RULE --> SYS
  ADMIN --> SYS
  SYS -- "認証・MFA" --> IDP
  SYS -- "通知メール" --> MAIL --> PART
  SYS -- "締め後の日次 CSV" --> ACC
  LEGACY -. "13か月分を移行（Q06）" .-> SYS
  SYS -- "アラート・稼働ログ" --> OPS
```

---

## 3. コンテナ構成（本番）

LAB 1 提案どおり「Web 画面／業務 API／バッチ」の3役割に分ける。ただし Web 画面と業務 API は **同じ Next.js アプリを1つのコンテナイメージ** にまとめ、`/api` 配下を業務 API とする（LAB 1 との差分は §8 参照）。

```mermaid
flowchart TB
  subgraph CLIENT["利用者端末"]
    PC["事務所PC・カウンター端末<br/>ブラウザ"]
    TAB["現場タブレット PWA<br/>Service Worker・IndexedDB 送信待ちキュー"]
  end
  subgraph EDGE["エッジ"]
    WAF["WAF・TLS 終端<br/>CDN（静的資産のみ）"]
  end
  subgraph APP["アプリケーション層（プライベートサブネット、2AZ）"]
    WEB["Web+業務API コンテナ ×2以上<br/>Next.js：SSR画面＋/api ルート<br/>入力検証・セッション・RPC呼出し"]
    BATCH["バッチワーカー<br/>業務日開始・失効処理・日次帳票<br/>会計CSV・奨励金計算・通知送信・アーカイブ"]
    SCHED["ジョブスケジューラ"]
  end
  subgraph DATA["データ層"]
    DB[("PostgreSQL マネージド<br/>Multi-AZ・PITR<br/>RPC・RLS・トリガー")]
    OBJ[("オブジェクトストレージ<br/>証憑・帳票PDF・CSV<br/>3年後 cold へ移動")]
    SEC["シークレット管理"]
  end
  subgraph EXT["外部"]
    IDP["IdP（OIDC・MFA）"]
    MAIL["メール配信"]
    SFTP["会計システム受信フォルダ<br/>SFTP または手動DL（Q11）"]
    MON["監視・ログ基盤<br/>外部稼働監視"]
  end

  PC --> WAF
  TAB --> WAF
  WAF --> WEB
  WEB -- "SQL（RPC のみ）" --> DB
  WEB -- "署名付きURL" --> OBJ
  WEB -- "OIDC" --> IDP
  SCHED --> BATCH
  BATCH --> DB
  BATCH --> OBJ
  BATCH -- "送信（outbox）" --> MAIL
  BATCH -- "固定送信元IP" --> SFTP
  WEB --> SEC
  BATCH --> SEC
  WEB -. "メトリクス・ログ" .-> MON
  BATCH -. "ジョブ結果" .-> MON
  DB -. "メトリクス" .-> MON
```

### 3.1 構成要素の責務

| 構成要素 | 責務 | 持たない責務 |
|---|---|---|
| Web+業務API | 画面描画、セッション管理、入力検証（zod）、利用者IDを DB セッションに設定して RPC を呼ぶ、オフライン同期 API | 業務ルールの最終判定（DB が行う）。DB への直接のテーブル書き込み |
| バッチワーカー | 定時ジョブ（§6）、通知の再送、会計 CSV の生成と送信、奨励金の計算（純関数、テストベクタで検証） | 締め・奨励金の **確定**（人が RPC で行う） |
| PostgreSQL | 全業務データ、業務ルール（参加資格・数量・締めロック・起票承認分離・状態遷移）、監査ログ、RLS | 画面ロジック |
| オブジェクトストレージ | 受入票・証憑画像・帳票 PDF・会計 CSV。保管区分ごとのライフサイクル | 業務データの正本（DB が正本） |
| PWA（現場タブレット） | ロット受付・引渡し記録の端末内一時保存と再送のみ | 取引の確定（オンライン必須）、個人情報の保持 |

### 3.2 業務 API のモジュールと機能の対応

| モジュール | LAB 1 機能 | 主な DB 関数（プロトタイプ名 → 本設計） |
|---|---|---|
| auth | F01 | `has_role` → `has_role`（`current_staff_id()` 基準に変更） |
| participants | F02 | `change_participant_status` → `change_qualification_status`、`buyer_block_reason` → `check_trade_eligibility` |
| lots | F03, F15-04 | `create_lot`（`client_op_id` で冪等化）、`record_lot_evaluation`、`update_lot_attributes`（新規） |
| trades / seri | F04, F05 | `create_trade`、`decide_trade`、`cancel_trade`、`record_seri_result`（新規） |
| corrections | F06 | `request_correction`、`decide_correction`（反対仕訳・差分を生成） |
| deliveries | F07, F15-04 | `record_delivery`（新規、トリガーから移す）、`release_delivery_hold` |
| settlement | F08 | `prepare_daily_reconciliation`（新規）、`close_business_day`、`request_reopen`（新規）、`record_payment` |
| incentives / rules | F09, F10 | `confirm_incentive_run`（新規）、`decide_rule_version` |
| notifications / reports / accounting | F11, F12, F13 | outbox 書込み、帳票ビュー、`create_accounting_export`（新規） |
| audit / ops / migration | F14, F16, F17 | 監査トリガー、`job_runs`、移行用ロール |

---

## 4. 配置構成

| 環境 | 用途 | データ | 構成 |
|---|---|---|---|
| dev | 開発者のローカル・共有開発 | 架空データ（LAB 2 seed を流用） | PostgreSQL コンテナ＋IdP のスタブ。Supabase ローカルは移行期間のみ併用可 |
| stg | 結合・総合テスト、UAT、負荷試験、リストア演習 | マスキング済みデータ（UAT は 10-05 の提供データ） | 本番と同じ構成要素・同じ IaC。台数のみ縮小 |
| prod | 本番 | 本番データ | 下図 |

```mermaid
flowchart LR
  subgraph R1["国内リージョン（主）"]
    subgraph AZ1["AZ-a"]
      W1["Web+API #1"]
      DB1[("DB primary")]
    end
    subgraph AZ2["AZ-c"]
      W2["Web+API #2"]
      DB2[("DB standby")]
      B1["バッチ"]
    end
    NAT["NAT（固定送信元IP）"]
  end
  subgraph R2["国内リージョン（副）"]
    SNAP[("DB スナップショット複製<br/>オブジェクト複製")]
  end
  LB["WAF＋ロードバランサ"] --> W1
  LB --> W2
  W1 --> DB1
  W2 --> DB1
  DB1 -- "同期レプリケーション" --> DB2
  DB1 -. "日次スナップショット・WAL 保管" .-> SNAP
  B1 --> NAT
```

- クラウド事業者は **国内リージョンを持つパブリッククラウド** とし、事業者名は Q17 の回答後に確定する【要確認: Q17】。データ・ログ・バックアップはすべて国内に置く。
- ネットワーク: 外部公開はロードバランサのみ。アプリはプライベートサブネット、DB は DB 専用サブネットでアプリからだけ接続できる。管理作業は踏み台サーバを置かず、監査ログが残るセッション接続で行う。
- 送信: 会計 SFTP の許可リスト登録用に、NAT の **固定送信元 IP** を用意する。
- リリース: CI/CD で stg に適用し、承認後に prod へ。本番リリースとメンテナンスは **サービス時間帯 02:00–10:00 の外**（平日 13:00–17:00 など）に限る【要確認: Q07】。

---

## 5. 非機能要件との対応

| NFR | 目標 | 設計上の対応 | 検証 |
|---|---|---|---|
| NFR-AVL-01 | 02:00–10:00 JST で月 99.5% | Web+API 2台以上を2AZ に分散、DB は Multi-AZ 自動フェイルオーバー。メンテナンスは時間帯外のみ | 外部稼働監視をサービス時間帯だけ集計した月次レポート |
| NFR-AVL-02 | 短時間の通信断でも作業継続 | ロット受付・引渡し記録のみ端末内キュー＋冪等再送（[ADR-008](../adr/ADR-008-offline-scope-reception-and-delivery-only.md)）。取引確定はオンライン必須 | 業務別の継続演習シナリオ（通信断 15 分、Q12 前提） |
| NFR-AVL-03 | RTO ≤ 4時間、RPO ≤ 15分 | DB の継続 WAL 保管による PITR（RPO は数分）、別リージョンへのスナップショット複製、IaC による再構築手順 | stg でリストア演習（G4 前に1回、以降は四半期ごと） |
| NFR-PERF-01 | 通常検索 p95 ≤ 2秒 | 業務日・参加者・取引コードの索引、監査ログの月別パーティション、7年分の索引設計（[02-table-definitions](../database/02-table-definitions.md)） | FIG-LOAD-01 で負荷試験 |
| NFR-PERF-02 | ピーク時に取引確定を遅らせない | 取引確定は短いトランザクション（業務日単位のロックは数ミリ秒）。帳票・CSV はバッチでピーク外に作成 | ピーク 1,200 取引/日・同時 60 人のシナリオ |
| NFR-SEC-01 | 管理・承認ロールに MFA | IdP で MFA（TOTP）を強制。対象ロールは [04](04-security-and-permissions.md) の表 | 認証シナリオテスト |
| NFR-SEC-03 | タイムアウト・ロック・異常ログ | 無操作タイムアウト、5回失敗で一時ロック、`security_events` に記録して監視 | セキュリティテスト |
| NFR-SEC-04 | TLS、バックアップと secret の分離 | TLS 1.2 以上、secret はシークレット管理（リポジトリに置かない）、バックアップは別アカウント権限で保護 | 設定レビュー |
| DR-RET-01 | 業務データ 7年オンライン、証憑 3年後 cold | DB に 7年保持（物理削除は承認制）、証憑はライフサイクルで cold へ（復元 2営業日以内）（[ADR-010](../adr/ADR-010-data-retention-7-years-and-archive.md)） | 保管ポリシー確認、cold 復元演習 |
| NFR-OPS-01 | health・バッチ・通知失敗・セキュリティ事象の監視 | [03-integrations](03-integrations.md) §5 のアラート一覧 | アラート演習 |
| NFR-OPS-02 | 規程・料率をデプロイなしで変更 | 規程版テーブルと画面（[ADR-007](../adr/ADR-007-rule-versioning-with-effective-dates.md)） | 新しい版による変更デモ |
| NFR-USE-01 / NFR-COMP-01 | キーボード操作、タブレット対応 | 画面設計側（wireframes / screen-specs）で対応 | usability テスト、互換性マトリクス |

---

## 6. 業務時間帯と定時処理（JST）

| 時刻 | 処理 | 種別 |
|---|---|---|
| 01:30 | 業務日の開始準備：市場カレンダーで当日が開場日か判定し `business_days` を作成。有効期限を過ぎた許可・承認を「失効」に更新、失効間近の通知（FR-PARTY-03） | バッチ |
| 02:00–10:00 | サービス時間帯。受付・評価・相対取引・せり結果・引渡し（RFP 02-07） | オンライン |
| 08:00–10:00 | 日次照合表の作成、照合責任者による締め（02-07 の「朝の取引締め」） | オンライン（人が実行） |
| 締め直後 | 会計 CSV の生成（IF-ACC-01） | バッチ（締めを契機） |
| 12:00 | 締めた業務日の会計 CSV を送信（それまでは締め解除の申請が可能、ADR-005・ADR-009） | バッチ |
| 11:00 まで | 日次帳票 RPT-01〜09 の作成完了（F12-04） | バッチ |
| 10:00 以降 | 承認付き訂正、入金日の登録、事務作業 | オンライン |
| 毎月 | 前月分の完納奨励金の計算（全取引の支払期日経過後）、照合責任者が確定 | バッチ＋人 |
| 毎日 夜間（サービス時間帯外） | 証憑のライフサイクル移動、保管期限到来データの一覧化（削除は承認制） | バッチ |

---

## 7. 業務ルールの実施場所（概要）

詳細は [02-data-flows](02-data-flows.md) 末尾の表。原則は「**不変条件は DB、入力の形式チェックと計算は アプリ／バッチ、最終判断は人**」。

---

## 8. LAB 1 提案との対応

| LAB 1 提案（システム構成・非機能） | 本設計 | 差分 |
|---|---|---|
| 国内リージョンのパブリッククラウド、冗長構成 | 同じ。事業者名は Q17 回答後 | なし |
| WAF・TLS | 同じ | なし |
| アプリ（コンテナ）：Web 画面／業務 API／バッチ | Web 画面と業務 API は **1イメージ**（Next.js）、バッチは別コンテナ | 変更。画面と API が同じ認証・検証コードを共有でき、配備単位が減る。負荷が分かれる場合は同じイメージを2サービスに分けて配備できる |
| RDB（冗長化）、PITR で RPO 15分 | PostgreSQL Multi-AZ＋PITR＋別リージョン複製 | なし（別リージョン複製は F16-03 のとおり） |
| オブジェクト保管、証憑 3年→cold | 同じ。保管区分を `attachments.retention_class` で管理 | なし |
| 監視・ログ（health・バッチ・通知） | 同じ＋セキュリティ事象・同期競合の滞留 | 追加 |
| 会計システム：CSV ファイル連携 | 締め後の日次 CSV（[ADR-009](../adr/ADR-009-accounting-integration-by-csv-after-close.md)） | なし |
| メール配信：外部参加者への通知 | outbox 方式で送信、3回まで再送 | なし |
| 環境：開発・検証・本番 | dev / stg / prod | なし |
| 管理者は MFA 必須、現場タブレットは PWA | MFA は管理・承認ロール、現場は個人アカウント＋PIN 切替 | なし（PIN の詳細は Q13 で確定） |

---

## 9. プロトタイプ（Vercel＋Supabase）との違い

| 観点 | LAB 2 プロトタイプ | 本設計（本番） | 理由 |
|---|---|---|---|
| ホスティング | Vercel（サーバーレス）＋Supabase Cloud | 国内リージョンのコンテナ＋マネージド PostgreSQL | [ADR-001](../adr/ADR-001-production-platform-domestic-cloud-containers.md)：可用性保証、固定送信元IP、データ・ログの国内保管、長時間バッチ |
| 認証 | Supabase Auth（メール＋パスワード、MFA なし） | OIDC 準拠の IdP＋MFA＋共用端末の PIN 切替 | [ADR-002](../adr/ADR-002-authentication-oidc-idp-mfa-and-shared-tablet-pin.md) |
| DB への経路 | ブラウザから PostgREST 経由で RPC・SELECT を直接呼べる | DB はアプリとバッチからのみ。ブラウザは業務 API だけを呼ぶ | 公開面を減らす。RLS は多層防御として残す |
| ルールの実施 | RPC・RLS・トリガー | 同じ方針を維持し、移植する | [ADR-004](../adr/ADR-004-business-rules-enforced-in-database.md) |
| 確定後の訂正 | 承認時に取引行の数量・単価・金額を **上書き**（変更前は訂正申請と監査ログに残る） | 取引行は不変。反対仕訳・差分の行を追加 | FR-CORR-02 の受入条件「承認後も元レコードはそのまま」を満たすため（[ADR-005](../adr/ADR-005-closed-day-lock-and-correction-by-reversal.md)） |
| 業務日 | 東京の暦日（`tokyo_today()`）、業務日は操作時に自動作成 | 02:00 起点の業務日、市場カレンダーで開場日のみ | [ADR-011](../adr/ADR-011-business-date-jst-and-market-calendar.md) |
| オフライン | なし | ロット受付・引渡しのみ | [ADR-008](../adr/ADR-008-offline-scope-reception-and-delivery-only.md) |
| 奨励金の保存 | service role でアップサート（再計算で上書き、監査ログの実行者が空） | 計算結果を「計算済み」で保存し、照合責任者が確定。確定後は不変、差額は次期 | [ADR-012](../adr/ADR-012-incentive-calculation-batch-and-locked-results.md) |
| 外部連携・通知・移行 | なし | 会計 CSV、メール、移行ツール | [03-integrations](03-integrations.md) |

テーブル単位の差分は [03-diff-vs-lab2-prototype](../database/03-diff-vs-lab2-prototype.md) を参照。

---

## 10. 要確認事項（本書で前提を置いたもの）

| 確認事項 | 本書の前提 |
|---|---|
| Q01 外部参加者のログイン | ログインしない。メール通知のみ |
| Q07 障害対応の時間帯 | 初期運用支援の30日だけ 02:00–10:00 オンコール。メンテナンスは時間帯外 |
| Q12 通信断の許容時間 | 最大15分 |
| Q13 MFA 対象・共用端末 | 1人1アカウント、現場は PIN 切替、MFA は管理・承認ロール |
| Q14 卸売業者の数・データ分離 | 最大3社が1システムを共用し、卸売業者ごとに閲覧範囲を分ける |
| Q15 業務日の切替時刻 | 02:00 JST 起点、翌 01:59 まで |
| Q17 導入形態 | 国内リージョンのパブリッククラウド（マネージドサービス中心） |

上記のほか、各 ADR で Q02・Q03・Q04・Q06・Q10・Q11・Q19・Q21〜Q23 を前提にしている。LAB 1 の質問一覧にない新規の確認事項 N-01〜N-05（消費税の扱い、休市日の支払期日、せり落札者の種別、同期競合の解消担当、保管期間の起算点と削除承認者）は [ADR 一覧](../adr/00-index.md) の末尾にまとめた。
