# LAB 4 — Bộ thiết kế chi tiết (Product A 桜水産市場)

Tài liệu thiết kế viết bằng tiếng Nhật (gửi khách, giống LAB 1). File này là mục lục bằng tiếng Việt cho người học và reviewer.

## Sản phẩm nộp ↔ file

| Hạng mục LAB 4 | File |
|---|---|
| Wireframe chi tiết | [wireframes/](wireframes/) — 22 màn hình (HTML + PNG). Số ①② trên hình khớp số mục trong screen spec. Màn hình tablet (SCR-002, 201, 204, 402) dùng khung 1024×768, nút ≥ 56px cho người đeo găng |
| Architecture design | [architecture/01-system-architecture.md](architecture/01-system-architecture.md), [02-data-flows.md](architecture/02-data-flows.md) (8 sequence diagram), [03-integrations.md](architecture/03-integrations.md), [04-security-and-permissions.md](architecture/04-security-and-permissions.md) |
| Screen spec màn hình cốt lõi | [screen-specs/00-index.md](screen-specs/00-index.md) (44 màn hình LAB 1 + sơ đồ chuyển màn hình), [00-common-rules.md](screen-specs/00-common-rules.md), 20 file spec |
| ADR | [adr/00-index.md](adr/00-index.md) — ADR-001 đến ADR-012 |
| DB diagram + điểm lệch so với LAB 2 | [database/01-er-diagram.md](database/01-er-diagram.md) (49 bảng), [02-table-definitions.md](database/02-table-definitions.md), [03-diff-vs-lab2-prototype.md](database/03-diff-vs-lab2-prototype.md) (52 điểm lệch D01–D52, đối chiếu với 4 file migration) |

Bộ thiết kế là đầu vào của LAB 5: mỗi task trên [GitHub Project](https://github.com/users/hieunt-3572/projects/1) có link tới screen spec và các điểm lệch Dxx mà task đó xử lý.

## Rẽ nhánh đặc thù Nhật nằm ở đâu
- **許可 và 承認 là hai căn cứ khác nhau**: bảng `participant_qualifications` (ADR-003, SCR-101〜103). Không vai trò nhân viên nào được "ghi đè" tư cách tham gia.
- **Ngày đã chốt chỉ sửa bằng bút toán đảo**: `trade_adjustments`, duyệt 2 cấp (ADR-005, SCR-303/321, SCR-502).
- **Giao hàng từng phần, kiểm tư cách lần nữa khi giao**: ADR-008, SCR-402/403.
- **完納奨励金 = 0 nếu có 1 khoản trả trễ**: tính bằng batch, người xác nhận rồi khóa, chênh lệch sau chuyển kỳ sau (ADR-012, SCR-601/602).
- **Quy chế có phiên bản và ngày hiệu lực**: ADR-007, SCR-701/703.
- **Ngày nghiệp vụ bắt đầu 02:00 JST theo lịch chợ**: ADR-011.

## Cách làm và kiểm tra
- AI làm theo 2 nhánh song song (UI và hệ thống). Một agent review độc lập chấm **7,5/10** và tìm ra 2 lỗi Critical: screen spec còn dùng tên hàm của prototype, và SCR-001 vẫn đăng nhập kiểu Supabase trái với ADR-002. Có thêm 7 lỗi Should-fix. Tất cả đã sửa. Báo cáo review nằm ngoài repo, ở `aidd-lab-product-a/.takumi/outputs/plans/261219-1700-lab4-design-lab5-backlog/reports/lab4-independent-review.md`.
- Mã RFP được trích đã đối chiếu với RFP (92/93; `OPT-01` là mã riêng của LAB 1).
- Mermaid chưa được render thử bằng công cụ, mới chỉ kiểm cú pháp bằng script. Cần xem lại trên GitHub.

## ⚠️ Quyết định cần bạn (PL) xác nhận
1. ✅ **Đã sửa ngày 20/12/2026 theo quyết định của PL** (xem [database/03-diff-vs-lab2-prototype.md](database/03-diff-vs-lab2-prototype.md) cuối file). Nội dung gốc: **Prototype LAB 2 vi phạm FR-CORR-02.** Khi duyệt đính chính, `decide_correction` ghi đè số lượng, đơn giá và thành tiền trên `trades`. RFP yêu cầu giữ nguyên bản gốc và sinh bản ghi đảo/chênh lệch. Thiết kế đã sửa (D01, ADR-005). Bạn quyết định: sửa luôn prototype trước khi nộp LAB 2, hay ghi vào danh sách điểm lệch và để LAB 5 xử lý.
2. **Production không dùng Vercel + Supabase** mà dùng container + PostgreSQL managed trên cloud vùng Nhật, đúng như LAB 1 đã hứa (ADR-001). Supabase/Vercel chỉ dùng cho demo đến G2. Thông tin về giới hạn gói Supabase/Vercel lấy từ tài liệu công khai, cần kiểm lại trước khi ký hợp đồng.
3. **Người duyệt đính chính cấp 1 là 照合責任者**, khác giả định Q10 đã gửi khách ở LAB 1 (照合事務). Lý do: 照合事務 là người nhập dữ liệu cần đính chính. Phải nói lại với khách khi hỏi lại Q10.
4. **Gỡ chốt ngày** chỉ được làm trước khi gửi CSV kế toán. CSV tạo lúc chốt nhưng gửi lúc 12:00 (giờ do AI tự đặt, phụ thuộc Q10/Q11).
5. **Cảnh báo tablet không đồng bộ quá 15 phút** khi chốt ngày (con số do AI tự đặt).
6. Thêm 2 vai trò `settlement_head` (照合部門長) và `auditor`. Giá trị `approval` đổi tên thành `participation_approval`.
7. **5 câu hỏi khách mới N-01〜N-05** (thuế tiêu dùng, hạn trả rơi vào ngày nghỉ, ai được thắng せり, ai xử lý xung đột đồng bộ, mốc tính 7 năm lưu trữ). Còn 1 câu chưa đánh số: cách làm tròn thành tiền.
8. 20 màn hình chỉ có trong danh sách, chưa có wireframe. Nếu reviewer muốn nhiều hơn, nên làm tiếp SCR-322 (duyệt đính chính) và SCR-A07 (xử lý xung đột đồng bộ).
