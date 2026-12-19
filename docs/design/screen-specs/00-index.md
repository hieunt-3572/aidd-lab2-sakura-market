# 画面設計書 索引（LAB 4 詳細設計・画面編）

> 対象：Product A「桜水産市場 取引管理システム」基本範囲。画面 ID は LAB 1 提案書の画面一覧（44 画面）をそのまま使う。
> 共通ルール：[00-common-rules.md](00-common-rules.md)　ワイヤーフレーム：[../wireframes/](../wireframes/)　プロトタイプの範囲：[../../scope-and-mock-list.md](../../scope-and-mock-list.md)

## 1. 本設計での扱い

- **詳細設計済み**：ワイヤーフレーム（PNG・HTML）と画面設計書を作成。LAB 5 のタスク分解の入力にする。
- **一覧のみ**：基本範囲に含むが、本設計では画面一覧と遷移だけを確定し、項目定義は次の設計ステップで作成する。
- **対象外**：該当なし（44 画面はすべて基本範囲。外部参加者向けポータル OPT-01 は画面一覧に含めていない）。

詳細設計の対象は、業務ルール上の判断（許可／承認、取引承認、締め、訂正、引渡し時の再判定、奨励金、規程版）と現場端末（共用タブレット・通信断）を含む 24 画面＋SCR-702（SCR-701/703 の仕様内に記載）。

## 2. 画面一覧（44 画面）

| 画面ID | 名称 | 端末 | 本設計での扱い | 対応ルート（LAB 2） | ワイヤーフレーム | 画面仕様 |
|---|---|---|---|---|---|---|
| SCR-001 | ログイン | PC・タブ | 詳細設計済み | `/login` | [PNG](../wireframes/scr-001-login.png) | [仕様](scr-001-login.md) |
| SCR-002 | ユーザー切替（PIN） | タブ | 詳細設計済み | —（プロトタイプ対象外） | [PNG](../wireframes/scr-002-pin-user-switch.png) | [仕様](scr-002-pin-user-switch.md) |
| SCR-003 | ホーム（当日の業務状況） | PC | 詳細設計済み | `/` | [PNG](../wireframes/scr-003-home.png) | [仕様](scr-003-home.md) |
| SCR-004 | 通知一覧 | PC・タブ | 一覧のみ | — | — | — |
| SCR-101 | 参加者一覧 | PC | 詳細設計済み | `/participants` | [PNG](../wireframes/scr-101-participant-list.png) | [仕様](scr-101-participant-list.md) |
| SCR-102 | 参加者登録・詳細 | PC | 詳細設計済み | `/participants/new`、`/participants/[id]` | [PNG](../wireframes/scr-102-participant-register-detail.png) | [仕様](scr-102-participant-register-detail.md) |
| SCR-103 | 参加資格の状態変更 | PC | 詳細設計済み | `/participants/[id]` | [PNG](../wireframes/scr-103-participant-status-change.png) | [仕様](scr-103-participant-status-change.md) |
| SCR-104 | 個人情報の開示等請求対応 | PC | 一覧のみ | — | — | — |
| SCR-201 | ロット受付 | タブ | 詳細設計済み | `/lots/new` | [PNG](../wireframes/scr-201-lot-reception-tablet.png) | [仕様](scr-201-lot-reception-tablet.md) |
| SCR-202 | ロット一覧 | PC・タブ | 一覧のみ | `/lots` | — | — |
| SCR-203 | ロット詳細 | PC・タブ | 一覧のみ | `/lots/[id]` | — | — |
| SCR-204 | 評価結果（目利き・下見）登録 | タブ | 詳細設計済み | `/lots/[id]` | [PNG](../wireframes/scr-204-lot-evaluation-tablet.png) | [仕様](scr-204-lot-evaluation-tablet.md) |
| SCR-205 | ロット属性の修正 | PC・タブ | 一覧のみ | — | — | — |
| SCR-301 | 相対取引入力 | PC・タブ | 詳細設計済み | `/trades/new` | [PNG](../wireframes/scr-301-aitai-trade-entry.png) | [仕様](scr-301-aitai-trade-entry.md) |
| SCR-302 | 取引一覧 | PC・タブ | 一覧のみ | `/trades` | — | — |
| SCR-303 | 取引詳細 | PC・タブ | 詳細設計済み | `/trades/[id]` | [PNG](../wireframes/scr-303-321-trade-detail-correction-request.png) | [仕様](scr-303-321-trade-detail-correction-request.md) |
| SCR-304 | 取引承認 | PC | 詳細設計済み | `/trades/approvals` | [PNG](../wireframes/scr-304-trade-approval-queue.png) | [仕様](scr-304-trade-approval-queue.md) |
| SCR-311 | せり結果登録 | PC・タブ | 詳細設計済み | `/seri/new` | [PNG](../wireframes/scr-311-seri-result-entry.png) | [仕様](scr-311-seri-result-entry.md) |
| SCR-312 | せり記録照会 | PC・タブ | 一覧のみ | `/seri` | — | — |
| SCR-321 | 訂正申請 | PC・タブ | 詳細設計済み | `/trades/[id]` | [PNG](../wireframes/scr-303-321-trade-detail-correction-request.png) | [仕様](scr-303-321-trade-detail-correction-request.md) |
| SCR-322 | 訂正承認 | PC | 一覧のみ | `/corrections` | — | — |
| SCR-401 | 引渡し状況一覧 | PC・タブ | 一覧のみ | `/deliveries` | — | — |
| SCR-402 | 引渡し記録登録 | タブ | 詳細設計済み | `/deliveries/[tradeId]` | [PNG](../wireframes/scr-402-delivery-record-tablet.png) | [仕様](scr-402-delivery-record-tablet.md) |
| SCR-403 | 引渡し例外・保留 | PC・タブ | 詳細設計済み | `/deliveries/holds` | [PNG](../wireframes/scr-403-delivery-exception-hold.png) | [仕様](scr-403-delivery-exception-hold.md) |
| SCR-501 | 日次照合表 | PC | 詳細設計済み | `/settlement` | [PNG](../wireframes/scr-501-502-daily-reconciliation-close.png) | [仕様](scr-501-502-daily-reconciliation-close.md) |
| SCR-502 | 業務日の締め | PC | 詳細設計済み | `/settlement` | [PNG](../wireframes/scr-501-502-daily-reconciliation-close.png) | [仕様](scr-501-502-daily-reconciliation-close.md) |
| SCR-503 | 紛争管理 | PC | 一覧のみ | — | — | — |
| SCR-504 | 入金日登録 | PC | 詳細設計済み | `/payments` | [PNG](../wireframes/scr-504-payment-date-entry.png) | [仕様](scr-504-payment-date-entry.md) |
| SCR-601 | 奨励金計算結果一覧 | PC | 詳細設計済み | `/incentives` | [PNG](../wireframes/scr-601-incentive-result-list.png) | [仕様](scr-601-602-incentive-list-detail.md) |
| SCR-602 | 奨励金明細 | PC | 詳細設計済み | `/incentives/[participantId]/[period]` | [PNG](../wireframes/scr-602-incentive-detail.png) | [仕様](scr-601-602-incentive-list-detail.md) |
| SCR-603 | 次期差額調整一覧 | PC | 一覧のみ | — | — | — |
| SCR-701 | 規程・料率版一覧 | PC | 詳細設計済み | `/rules` | [PNG](../wireframes/scr-701-rule-version-list.png) | [仕様](scr-701-703-rule-versions.md) |
| SCR-702 | 規程版の起票・編集 | PC | 一覧のみ（入力項目は SCR-701/703 仕様に記載） | `/rules/new` | — | [仕様](scr-701-703-rule-versions.md) |
| SCR-703 | 規程版の承認・ロールバック | PC | 詳細設計済み | `/rules/[id]` | [PNG](../wireframes/scr-703-rule-version-approval-rollback.png) | [仕様](scr-701-703-rule-versions.md) |
| SCR-801 | 帳票出力 | PC | 一覧のみ | — | — | — |
| SCR-802 | 会計連携出力 | PC | 一覧のみ | — | — | — |
| SCR-901 | 監査ログ検索 | PC | 詳細設計済み | `/audit` | [PNG](../wireframes/scr-901-audit-log-search.png) | [仕様](scr-901-audit-log-search.md) |
| SCR-A01 | ユーザー一覧・登録 | PC | 一覧のみ | `/admin/users`（閲覧のみ） | — | — |
| SCR-A02 | 役割・権限設定 | PC | 詳細設計済み | `/admin/users` | [PNG](../wireframes/scr-a02-role-permission-settings.png) | [仕様](scr-a02-role-permission-settings.md) |
| SCR-A03 | 業務日・市場カレンダー | PC | 一覧のみ | — | — | — |
| SCR-A04 | マスタ管理 | PC | 一覧のみ | — | — | — |
| SCR-A05 | 通知設定 | PC | 一覧のみ | — | — | — |
| SCR-A06 | 運用監視 | PC | 一覧のみ | — | — | — |
| SCR-A07 | 同期データの調停 | PC・タブ | 一覧のみ | — | — | — |

集計：詳細設計済み 24 画面（ワイヤーフレーム 22 枚、画面設計書 20 本）、一覧のみ 20 画面、対象外 0 画面。

## 3. 画面遷移図（主要な業務の流れ）

```mermaid
flowchart LR
  S001["SCR-001 ログイン"] --> S003["SCR-003 ホーム"]
  S001 -. 共用タブレット .-> S002["SCR-002 PIN切替"]

  subgraph G1["参加者"]
    S101["SCR-101 参加者一覧"] --> S102["SCR-102 登録・詳細"]
    S102 --> S103["SCR-103 状態変更"]
  end

  subgraph G2["現場タブレット"]
    S201["SCR-201 ロット受付"] --> S204["SCR-204 評価登録"]
    S402["SCR-402 引渡し記録"]
  end

  subgraph G3["取引"]
    S301["SCR-301 相対取引入力"] --> S304["SCR-304 取引承認"]
    S311["SCR-311 せり結果登録"] --> S304
    S304 --> S303["SCR-303 取引詳細"]
    S303 --> S321["SCR-321 訂正申請"] --> S322["SCR-322 訂正承認"]
  end

  subgraph G4["照合・精算"]
    S501["SCR-501 日次照合"] --> S502["SCR-502 締め"]
    S504["SCR-504 入金日"] --> S601["SCR-601 奨励金一覧"] --> S602["SCR-602 明細"]
  end

  subgraph G5["規程・管理"]
    S701["SCR-701 規程版一覧"] --> S702["SCR-702 起票"] --> S703["SCR-703 承認・ロールバック"]
    S901["SCR-901 監査ログ"]
    SA02["SCR-A02 役割・権限"]
  end

  S002 --> S201
  S002 --> S204
  S002 --> S402
  S003 --> S101
  S003 --> S301
  S003 --> S311
  S003 --> S501
  S204 -- 評価済みロット --> S301
  S303 --> S402
  S402 -- 資格NGで保留／例外 --> S403["SCR-403 例外・保留"]
  S103 -. 停止解除で保留解除可 .-> S403
  S403 -- 回復しない --> S321
  S502 -- 締め後の修正 --> S321
  S602 --> S703
  S101 --> S104["SCR-104 開示等請求"]
```

## 4. 業務上の分岐（直線の流れにしない箇所）

| 分岐 | どこで | 内容 | 根拠 |
|---|---|---|---|
| 許可と承認 | SCR-101／102／103／301／311／402 | 仲卸＝許可、売買参加者＝承認。番号ラベル・必須項目・参加上限・停止解除の道筋（条件付き解除／再審査）が異なる | 02-08、12-06、FIG-004、T2 |
| 取引時と引渡し時の二重判定 | SCR-301／304／402 | 登録時・承認時・引渡し時に資格を判定。引渡し時の NG は保留 | BR-PERM-01、FIG-014、T17 |
| 締め前と締め後 | SCR-303／321／501／502 | 締め前は取消可、締め後は訂正申請のみ（承認 2 段階） | BR-CLOSE-01、T4、Q10 |
| オンラインとオフライン | SCR-201／402 と他 | 受付・引渡しのみ端末保存。取引確定はオンライン必須 | NFR-AVL-02、T9、Q12 |
| 期日内と遅延 | SCR-504／601／602 | 1 件でも遅延すれば当期の奨励金 0 円、確定後の修正は次期差額 | BR-INC-01、T6 |
| 規程版の発効日 | SCR-601／602／701／703 | 取引日時点で発効していた版を適用。ロールバックは新しい版 | GOV-RULE-01、T5 |
