# Các bảng trong database

Nguồn chính xác là `supabase/migrations/`. Sơ đồ này để LAB 4 đối chiếu với DB diagram.

```mermaid
erDiagram
  profiles ||--o{ trades : "created_by / decided_by"
  participants ||--o{ participant_status_history : ""
  participants ||--o{ lots : "wholesaler_id (卸売業者)"
  participants ||--o{ trades : "seller_id / buyer_id"
  participants ||--o{ incentive_results : ""
  business_days ||--o{ lots : ""
  business_days ||--o{ trades : ""
  lots ||--o{ lot_evaluations : ""
  lots ||--o{ trades : ""
  trades ||--o{ trade_corrections : ""
  trades ||--o{ trade_adjustments : "反対仕訳・再計上"
  trade_corrections ||--o{ trade_adjustments : ""
  trades ||--o{ deliveries : "分割引渡し"
  trades ||--o| payments : ""
  rule_versions ||--o{ incentive_results : ""
```

| Bảng | Nội dung | Điểm nghiệp vụ |
|---|---|---|
| `profiles` | User nội bộ và danh sách vai trò (`app_role[]`) | Vai trò do admin gán, không lấy từ metadata |
| `participants` | 卸売業者 / 仲卸 / 売買参加者 / 買出人 | `basis` bắt buộc khớp `kind`: 仲卸 = 許可, 売買参加者 = 承認 (check constraint); `daily_limit` chỉ cho 売買参加者 |
| `participant_status_history` | Lịch sử đổi trạng thái | Ghi qua hàm, bắt buộc lý do |
| `business_days` | Ngày nghiệp vụ, mở/đã chốt | Ngày đã chốt khóa giao dịch (trigger) |
| `lots`, `lot_evaluations` | Lô hàng và đánh giá độ tươi | `available_qty` chỉ đổi qua hàm giao dịch; đánh giá do người làm |
| `trades` | 相対取引 và せり (`deal_type`) | Người duyệt ≠ người tạo (check constraint + hàm); 却下 → 取消. Số lượng, đơn giá, thành tiền ghi lúc tạo **không bao giờ bị sửa** (trigger); ngày đã chốt chỉ được đổi cờ `confirmed ↔ under_correction` |
| `trade_corrections` | Đính chính sau khi xác nhận | Lưu `before_values`/`after_values`, người duyệt ≠ người xin |
| `trade_adjustments` | Bút toán của đính chính đã duyệt (FR-CORR-02) | Mỗi lần duyệt sinh 1 dòng đảo (âm, giá trị đang hiệu lực) + 1 dòng ghi lại (giá trị mới), ghi vào ngày nghiệp vụ đang mở. Chỉ INSERT. Giá trị hiệu lực = `trades` + tổng dòng điều chỉnh, đọc qua hàm `effective_quantity / effective_unit_price / effective_amount` |
| `deliveries` | Giao hàng nhiều lần | Không giao vượt số lượng; người mua mất tư cách → `hold` |
| `payments` | Ngày thanh toán | Một giao dịch một lần thanh toán, đủ số tiền |
| `rule_versions` | Phiên bản bảng tỷ lệ thưởng | Đã duyệt thì không sửa; chỉ áp dụng từ ngày mai trở đi |
| `incentive_results` | Kết quả 完納奨励金 theo kỳ | Chỉ server ghi, sau khi tính lại |
| `audit_logs` | Nhật ký mọi thay đổi | Trigger tự ghi; chỉ admin và 照合責任者 đọc được |
