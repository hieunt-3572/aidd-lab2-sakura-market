import { Field, PostForm, RoleNotice, SubmitButton, TextInput } from "@/components/form-controls";
import { Card } from "@/components/ui-primitives";
import { hasRole, type CurrentUser } from "@/lib/auth/current-user";

type TradeForActions = { id: string; status: string; created_by: string | null; quantity: number; unit_price: number };

/** Actions on one trade, shown by state and role. The database enforces the same rules again. */
export function TradeActionPanels({ trade, user, delivered, dayClosed }: {
  trade: TradeForActions; user: CurrentUser; delivered: number; dayClosed: boolean;
}) {
  const back = `/trades/${trade.id}`;
  const isCreator = trade.created_by === user.id;

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {trade.status === "pending" && (
        <Card title="承認・却下（取引責任者）">
          <RoleNotice allowed={hasRole(user, "trade_manager")} role="取引責任者" />
          {isCreator && <p className="mb-2 text-xs text-amber-800">あなたが起票した取引です。承認・却下は別の取引責任者が行います。</p>}
          <PostForm action={`/api/trades/${trade.id}/decision`} back={back}>
            <Field label="却下理由（却下する場合は必須）"><TextInput name="reason" maxLength={200} /></Field>
            <div className="flex gap-2">
              <SubmitButton name="decision" value="approve">承認して確定</SubmitButton>
              <SubmitButton name="decision" value="reject" tone="danger">却下（取消）</SubmitButton>
            </div>
          </PostForm>
        </Card>
      )}
      {(trade.status === "pending" || trade.status === "confirmed") && delivered === 0 && !dayClosed && (
        <Card title="締め前の取消（FR-AITAI-03）">
          <RoleNotice allowed={hasRole(user, "trade")} role="取引担当" />
          <PostForm action={`/api/trades/${trade.id}/cancel`} back={back}>
            <Field label="取消理由"><TextInput name="reason" required maxLength={200} /></Field>
            <SubmitButton tone="danger">取消してロットの数量を戻す</SubmitButton>
          </PostForm>
        </Card>
      )}
      {trade.status === "confirmed" && (
        <Card title="訂正申請（確定後の修正は申請と承認で行う）">
          <RoleNotice allowed={hasRole(user, "trade", "delivery")} role="取引担当・配送担当" />
          <PostForm action={`/api/trades/${trade.id}/corrections`} back={back} className="grid gap-3 sm:grid-cols-2">
            <Field label="訂正後の数量" hint={delivered > 0 ? `引渡し済み ${delivered} を下回れません` : undefined}>
              <TextInput name="quantity" type="number" step={0.1} min={0.1} defaultValue={trade.quantity} required />
            </Field>
            <Field label="訂正後の単価（円）"><TextInput name="unit_price" type="number" min={0} defaultValue={trade.unit_price} required /></Field>
            <div className="sm:col-span-2"><Field label="訂正理由"><TextInput name="reason" required maxLength={200} /></Field></div>
            <div><SubmitButton>訂正を申請</SubmitButton></div>
          </PostForm>
        </Card>
      )}
    </div>
  );
}
