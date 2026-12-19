# 02 — 主要データフロー

> 対象: 桜水産市場 取引管理システム／LAB 4 詳細設計 ／ 日付: 2026-12-19
> 表記: 「業務API」= Next.js の `/api` ルート、「DB」= PostgreSQL の RPC（SECURITY DEFINER 関数）とトリガー、「バッチ」= バッチワーカー
> 各フローの末尾に、そのフローのルールを **どこで強制するか** を書く。一覧は §9。

共通の決まり:

- 業務API は利用者IDを DB セッションに設定してから RPC を1回呼ぶ。1回の RPC が1トランザクション。
- **記録が必要な拒否**（参加資格による拒否、締め済み日への変更の試み）は例外で巻き戻さず、判定記録を保存したうえで結果コード `rejected` と理由を返す。それ以外の入力エラーは例外で返す。
- 業務日は 02:00 JST 起点（[ADR-011](../adr/ADR-011-business-date-jst-and-market-calendar.md)）。

---

## 1. ロット受付（オフライン対応）→ 評価記録

```mermaid
sequenceDiagram
  autonumber
  actor I as 受付担当（共用タブレット）
  participant P as PWA 端末内キュー
  participant A as 業務API
  participant D as DB
  actor J as 評価担当
  I->>P: 品目・荷主／船・卸売業者・数量を入力、仮番号を貼付
  P->>P: client_op_id（UUID）を付けて IndexedDB に保存
  alt 通信可能
    P->>A: POST /api/sync/lots
  else 通信断（15分まで、Q12 前提）
    P-->>I: 「送信待ち n 件」を表示し、受付を続ける
    Note over P: 復帰後に古い順に同じ client_op_id で再送
    P->>A: POST /api/sync/lots
  end
  A->>D: create_lot(..., client_op_id, recorded_at_device)
  alt client_op_id が登録済み
    D-->>A: 既存のロットを返す（二重登録しない）
  else 休市日・締め済み業務日・卸売業者が無効
    D->>D: sync_conflicts に記録
    D-->>A: rejected と理由
    A-->>P: 競合として表示（SCR-A07 で人が解消）
  else 正常
    D->>D: 業務日ロックで lot_code を採番、受入数量を lot_quantity_movements に記録、監査ログ
    D-->>A: lot_id と lot_code
  end
  A-->>P: 仮番号と正式ロットコードの対応を返す
  J->>A: 鮮度・等級を登録（人が判定した結果のみ）
  A->>D: record_lot_evaluation()
  D->>D: 評価者・時刻を記録、ロット状態を「評価済」へ
```

ルールの所在: 冪等性（`lots.client_op_id` の一意制約）、業務日・卸売業者の有効性（RPC）、数量 > 0（CHECK）、判定は人（CAP-HUMAN-01、システムは記録のみ）。

---

## 2. 相対取引の入力 → 承認（起票者 ≠ 承認者）

```mermaid
sequenceDiagram
  autonumber
  actor T as 取引担当
  actor M as 取引責任者
  participant A as 業務API
  participant D as DB
  T->>A: ロット・買い手・数量・単価を入力
  A->>A: 入力形式の検証（zod）
  A->>D: create_trade()
  D->>D: 権限 trade を確認、業務日ロックを取得
  D->>D: 業務日が開場中か、ロットが評価済みか、売り手の市場登録が有効か
  D->>D: check_trade_eligibility（買い手の許可または承認、有効期間、状態、参加上限）
  D->>D: eligibility_checks に判定結果を保存
  alt 不適格または数量不足
    D-->>A: rejected（例：承認が再審査中のため取引できません）
    A-->>T: 理由を表示
  else 適格
    D->>D: trade_code 採番、状態=確認待ち、ロット数量を引当
    D-->>A: trade_id
  end
  M->>A: 確認待ち一覧で承認
  A->>D: decide_trade(approve)
  D->>D: 起票者と同一人物なら拒否
  D->>D: 承認時点で参加資格を再判定
  D->>D: 状態=確定、支払期日を確定（その時点で有効な支払条件の版から）
  opt 却下
    M->>A: 却下理由を入力
    A->>D: decide_trade(reject)
    D->>D: 状態=取消、引当数量を戻す
  end
```

ルールの所在: 許可・承認の判定（BR-PERM-01、FR-PARTY-02）と参加上限（TBL-ACTOR-01）は RPC。起票者 ≠ 承認者は RPC と CHECK 制約の二重。ロット残数量の非負は CHECK（BR-LOT-02）。
「下書き」（FIG-012）は画面の入力中状態として扱い、DB には「確認待ち」から保存する（意図的な簡略化）。

---

## 3. せり結果の記録

```mermaid
sequenceDiagram
  autonumber
  actor T as 取引担当（せり記録）
  participant A as 業務API
  participant D as DB
  Note over T: せりの進行と落札の判断は人。システムは確定した最終結果だけを受け取る
  T->>A: 落札者・数量・単価・落札時刻・FORM-SERI-01 の伝票番号・確認者
  A->>D: record_seri_result()
  D->>D: 落札者が仲卸または売買参加者か（前提、要確認）
  D->>D: check_trade_eligibility と参加上限（相対取引と同じ判定）
  D->>D: trades（deal_type=seri）と seri_results を作成、状態=確認待ち
  Note over D: 以降の承認・引渡し・照合は相対取引と同じ
```

ルールの所在: 落札者の種別（トリガー、前提【要確認: 新規 N-03】）、資格判定（RPC）。符丁・手書き記号の自動認識はしない（SCOPE-OUT-02）。

---

## 4. 引渡し（分割・資格の再確認・保留と解除）

```mermaid
sequenceDiagram
  autonumber
  actor DL as 配送担当（タブレット）
  participant A as 業務API
  participant D as DB
  actor PA as 参加者管理（市場運営）
  DL->>A: 1回分の引渡し数量・時刻（オフライン時は §1 と同じキュー経由）
  A->>D: record_delivery(client_op_id, handed_over_at)
  D->>D: 取引を行ロック、実効数量（訂正後）と引渡し累計を計算
  alt 累計が実効数量を超える、取引が確定でない、訂正申請中
    D->>D: sync_conflicts に記録
    D-->>A: rejected と理由
  else 例外（不足・過剰・破損・返品）
    D->>D: 理由コード必須、累計に含めない、証憑を添付できる
  else 通常
    D->>D: check_trade_eligibility（引渡しの業務日で再判定、FIG-014）
    alt 許可または承認が停止・失効・期間外
      D->>D: 状態=保留、理由を記録、通知 outbox へ（市場運営宛て）
    else 有効
      D->>D: 状態=完了。累計=実効数量になれば取引の引渡し状態=完了（BR-DEL-03）
    end
  end
  PA->>A: 保留を解除（理由を入力）
  A->>D: release_delivery_hold()
  D->>D: 参加資格を再判定。回復していなければ拒否
  D->>D: 状態=解除済、解除者・時刻・理由を記録
```

ルールの所在: 数量の上限（RPC、取引の行ロック下）、資格の再確認と保留（RPC、判定は `eligibility_checks` に残す）、解除権限（RBAC: participant_admin、Q05 前提）。精算は取引確定日で計上し、引渡しは奨励金に影響しない（Q05 前提）。

---

## 5. 日次照合と締め

```mermaid
sequenceDiagram
  autonumber
  actor S as 照合事務
  actor SM as 照合責任者
  participant A as 業務API
  participant D as DB
  participant B as バッチ
  S->>A: 日次照合表を作成（業務日を指定）
  A->>D: prepare_daily_reconciliation()
  D->>D: 取引・引渡し・例外・保留・訂正中を集計し、差異を一覧（FR-SETTLE-01）
  S->>A: 差異ごとに紛争登録または解消を記録（FR-SETTLE-03）
  SM->>A: 締めを実行
  A->>D: close_business_day()
  D->>D: 業務日ロックを取得（進行中の取引作成の終了を待つ）
  D->>D: 確認待ち0件、未解消の同期競合0件、端末が報告した送信待ち0件、差異メモ入力済み、照合表が最新か
  D->>D: business_days=closed、照合表を確定、business_day_lock_events に記録
  D->>D: outbox に「締め完了」イベント
  B->>D: create_accounting_export(業務日)
  B->>B: CSV を生成・保存（送信は締めた日の 12:00、03-integrations §1）
  Note over D: 以後、この業務日に属する行は UPDATE と DELETE を受け付けない
  opt 締め解除（会計 CSV の送信前に限る）
    SM->>A: 解除申請（理由）
    A->>D: request_reopen()
    Note over A: 申請中は CSV 送信を止める。照合部門長が承認すると open に戻り、未送信の CSV は無効。送信後は申請できず訂正フローのみ
  end
```

ルールの所在: 前提条件と締め（RPC、業務日ロック）、締め後の不変性（トリガー、例外経路なし）、締め解除の承認（RPC、申請者 ≠ 承認者）。締め解除の条件は【要確認: Q10】。

---

## 6. 入金日の登録 → 完納奨励金の計算と確定

```mermaid
sequenceDiagram
  autonumber
  actor S as 照合事務
  actor SM as 照合責任者
  participant A as 業務API
  participant D as DB
  participant B as バッチ
  S->>A: 入金日を登録（手入力または定型 CSV）
  A->>D: record_payment()（payment_records に追記し、取引へ配分）
  Note over D: 登録済みの入金日は上書きしない。誤りは訂正申請（対象=入金）で直す
  S->>A: 対象期間の計算を依頼
  A->>D: job を登録（依頼者を記録）
  B->>D: 対象期間の取引・入金・規程版を取得
  Note over B: 期間内の全取引で、支払済みか支払期日を過ぎていること
  B->>B: calculate_incentive（純関数。税係数 110/100、円未満切捨て、猶予なし、1件でも期日超過なら0円）
  B->>D: incentive_runs（計算済み）と参加者別・取引別の明細を保存
  SM->>A: 結果を確認して確定
  A->>D: confirm_incentive_run()
  D->>D: 依頼者 ≠ 確定者、期間内の業務日がすべて締め済み、訂正申請中の取引なし
  D->>D: run=確定、期間=ロック。確定後の結果は不変
  Note over D: ロック後に発生した訂正や入金日の訂正は incentive_adjustments として次期に差額を計上（INC-EDGE-02）
```

ルールの所在: 計算式は バッチの純関数（INC-EDGE-01〜03 のテストベクタで検証）、確定の前提と不変性は RPC と トリガー、適用版の解決は「取引の業務日時点で有効な承認済みの版」（FR-AUDIT-03 のため明細に版IDを保存）。算定期間・適格金額・対象者は【要確認: Q03】、入金データの取得元は【要確認: Q02】。

---

## 7. 確定後の訂正（申請 → 承認 → 反対仕訳・差分）

```mermaid
sequenceDiagram
  autonumber
  actor R as 取引担当・配送担当
  actor S1 as 照合責任者（1段目）
  actor S2 as 照合部門長（2段目）
  participant A as 業務API
  participant D as DB
  R->>A: 訂正申請（対象取引、訂正後の値、理由コード、証憑）
  A->>D: request_correction()
  D->>D: correction_requests に保存。締め済み日なら required_levels=2、未締めなら1（Q10 前提）
  Note over D: 元の取引は変えない。実効状態のビューでは「更正中」と表示
  S1->>A: 承認、却下、または追加情報の要求
  A->>D: decide_correction(level=1)
  D->>D: 申請者と別人か確認
  opt 2段階が必要な場合
    S2->>A: 承認または却下
    A->>D: decide_correction(level=2)
    D->>D: 申請者・1段目と別人か確認
  end
  D->>D: 当日の開いている業務日のロックを取得
  D->>D: 金額が増える場合は参加資格と参加上限を再判定
  D->>D: trade_adjustments に反対仕訳と差分（取消の場合は反対仕訳のみ）を追加、計上日=当日の業務日
  D->>D: ロット数量の movement、奨励金期間がロック済みなら incentive_adjustments
  D->>D: 監査ログ（申請ID・理由・変更前後）
  Note over D: 元の取引行と、締め済み日の照合表・会計 CSV は変更しない
```

ルールの所在: 申請と承認段数、別人チェック（RPC と CHECK）、反対仕訳の生成（RPC）、元レコードの不変（トリガー）。FR-CORR-01〜03、B.4、FORM-CORR-01 に対応。

---

## 8. 規程版の変更（発効日・ロールバック）

```mermaid
sequenceDiagram
  autonumber
  actor RA as ルール管理者
  actor RP as 規程承認者（照合部門長）
  participant A as 業務API
  participant D as DB
  participant B as バッチ
  RA->>A: 新しい版を起票（料率・閾値・係数、発効日）
  A->>D: create_rule_version()（パラメータを JSON スキーマで検証、status=draft）
  RP->>A: 承認
  A->>D: decide_rule_version(approve)
  D->>D: 起票者 ≠ 承認者、発効日は翌業務日以降、同じ年度の承認は4件まで（GOV-RULE-01）
  alt 発効前に取り下げる
    RP->>A: 取り下げ
    A->>D: decide_rule_version(withdraw)
    D->>D: status=withdrawn
  else 発効後に元へ戻す（ロールバック）
    RA->>A: 戻したい版の値を複写して新しい版を起票（rollback_of を設定）
    Note over D: 新しい版として承認を受け、将来日に発効。過去の結果は再計算しない
  end
  B->>D: 計算時に resolve_rule_version（業務日時点で有効な承認済みの版）
```

ルールの所在: 承認済みの版の値は凍結（トリガー）、承認条件（RPC）、年4回の上限（RPC、年度の起点は Q19 前提の4月）。計算式そのものの変更は対象外で、変更管理（CR）とする【要確認: Q04】。

---

## 9. 業務ルールの実施場所（一覧）

| ルール | RFP | プロトタイプ（LAB 2） | 本設計 |
|---|---|---|---|
| 取引確定時の許可・承認の有効性 | BR-PERM-01、FR-PARTY-02 | RPC（`buyer_block_reason`、TS に同じ判定の複製あり） | RPC `check_trade_eligibility` に一本化し、判定結果を記録。画面の事前表示も同じ RPC を呼ぶ |
| 参加上限（売買参加者） | TBL-ACTOR-01、Q22 | RPC（業務日ロック下で当日合計を確認） | 同じ。上限値は発効日つきの版で管理 |
| 引渡し時の再確認と保留 | FIG-014 | INSERT トリガー | RPC `record_delivery` に移す（オフライン同期の結果コードを返すため） |
| ロット残数量の非負と履歴 | BR-LOT-02 | CHECK＋RPC（履歴は監査ログのみ） | CHECK＋RPC＋`lot_quantity_movements` 台帳 |
| 起票者 ≠ 承認者 | FIG-012、GOV-RULE-01、02-08 | CHECK＋RPC（取引・訂正・規程） | 同じ。訂正は全段、締め解除・奨励金の確定にも適用 |
| 締め済み日の直接修正禁止 | BR-CLOSE-01、FR-CORR-03 | トリガー（訂正 RPC はセッション変数で通過） | トリガーに例外経路を設けない。試みは `security_events` に記録 |
| 訂正は反対仕訳・差分 | FR-CORR-02、B.4 | 承認時に取引行を上書き | RPC が `trade_adjustments` を追加 |
| 規程版の凍結・発効日 | GOV-RULE-01、NFR-OPS-02 | トリガー＋RPC（翌日以降の発効） | 同じ＋年4回、ロールバックは新しい版 |
| 完納奨励金の計算 | BR-INC-01 | TS 純関数（API 内）＋service role で保存 | TS 純関数（バッチ）＋DB で確定・不変化 |
| 業務日の判定 | B.4 | 東京の暦日 | 02:00 起点の業務日＋市場カレンダー |
| 入力形式 | — | zod | zod（維持） |
| 鮮度・品質の判定 | CAP-HUMAN-01 | 人が入力 | 人が入力（維持） |
