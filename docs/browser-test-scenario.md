# Kịch bản kiểm thử trên trình duyệt

Chạy trên URL demo https://aidd-lab2-sakura-market.vercel.app. Mật khẩu chung của tài khoản demo: `Sakura-Demo-2026`.
Kịch bản có ghi thêm dữ liệu (2 giao dịch, 1 đính chính) nhưng không chốt ngày, không đổi trạng thái người tham gia hay phân quyền.

| TC | Nội dung | Tài khoản | Kỳ vọng |
|---|---|---|---|
| TC01 | Mở `/trades` và `/api/trades` khi chưa đăng nhập | — | Bị chuyển về `/login?next=%2Ftrades`; API trả `{"error":"ログインが必要です"}` |
| TC02 | Đăng nhập sai rồi đúng mật khẩu | trader | Sai: thông báo lỗi đỏ. Đúng: vào ホーム, thấy nhãn デモ環境 |
| TC03 | Xem 参加者 | trader | 仲卸 = 許可, 売買参加者 = 承認; M-03 一時停止, B-03 再審査中 |
| TC04 | Tạo 相対取引 cho M-03; cho B-02 với 10 × 90.000円 | trader | Bị từ chối: 「許可が一時停止中」, 「参加上限」 |
| TC05 | Mở danh sách 落札者 ở せり結果の記録 | trader | Chỉ có mã M- và B-, không có R- (買出人) |
| TC06 | Tạo giao dịch hợp lệ cho M-01, rồi duyệt | trader → manager | trader không tự duyệt được; manager 「承認して確定」 → 確定 |
| TC07 | Đính chính đơn giá giao dịch ngày 2026-11-05 (đã chốt) thành 777 | trader → manager | Không sửa trực tiếp được; sau khi duyệt đơn giá = 777, lịch sử giữ giá cũ |
| TC08 | Xem 保留中の引渡し | manager | T-20261210-0099 của 魚源 bị giữ, lý do 「引渡し時の資格確認」 |
| TC09 | Xem 完納奨励金 kỳ 2026-11 | manager | R-02 trễ thanh toán → 0円; người khác > 0 |
| TC10 | Xem 監査ログ | trader → admin | trader không thấy dòng nào; admin thấy thay đổi đơn giá của TC07 |

Không bấm các nút làm đổi trạng thái chung của demo: 「〜を締める」, 「ロールバックする」, 「変更して履歴に記録」, 「解除」, 「取消してロットの数量を戻す」, nút lưu ở ユーザー・権限.

## Kết quả

Chạy ngày 2026-12-19 bằng Claude in Chrome. TC01 chạy trên production (https://aidd-lab2-sakura-market.vercel.app).
TC02–TC10 chạy trên `http://localhost:3000` với cùng commit (`10409e5`) và Supabase local có dữ liệu mẫu sạch, vì extension không nhập mật khẩu trên tên miền thật; nhờ vậy dữ liệu demo trên production cũng không bị thay đổi.

| TC | Kết quả | Ghi chú | Bằng chứng |
|---|---|---|---|
| TC01 | PASS | `/trades` → `/login?next=%2Ftrades`; `/api/trades` trả `{"error":"ログインが必要です"}` | [GIF](test-evidence/TC01_login_redirect.gif) |
| TC02 | PASS | Sai mật khẩu: 「メールアドレスまたはパスワードが正しくありません」; đúng: vào 「ホーム — 業務日 2026-12-18」 | [GIF](test-evidence/TC02_login_wrong_then_ok.gif) |
| TC03 | PASS | M-01〜M-04 = 許可, B-01〜B-03 = 承認; M-03 一時停止, B-03 再審査中 | [GIF](test-evidence/TC03_participants_basis.gif) |
| TC04 | PASS | M-03: 「許可が一時停止中のため取引できません」; B-02 10kg × 90.000円: 「参加上限（1日 800,000円）を超えます」 | [GIF](test-evidence/TC04_trade_eligibility_block.gif) |
| TC05 | PASS | 落札者 chỉ có B-01〜03, M-01〜04, không có R- | [GIF](test-evidence/TC05_seri_bidders_only_M_B.gif) |
| TC06 | PASS | Tạo T-20261218-0007 (確認待ち); trader bấm 「承認して確定」 → 「取引承認の権限がありません」; manager duyệt → 確定 | [GIF](test-evidence/TC06_no_self_approval.gif) |
| TC07 | PASS | T-20261105-0006: chỉ có 訂正申請; sau khi manager duyệt: 75kg × 777円 = 58.275円, lịch sử giữ 960円 / 72.000円 | [GIF](test-evidence/TC07_closed_day_correction.gif) |
| TC08 | PASS | T-20261210-0099 (M-03 魚源) bị giữ: 「引渡し時の資格確認: 許可が一時停止中…」 | [GIF](test-evidence/TC08_delivery_hold_recheck.gif) |
| TC09 | PASS | R-02 trễ 1 lần (T-20261102-0003) → 0円; 6 người mua khác > 0 | [GIF](test-evidence/TC09_incentive_zero_if_late.gif) |
| TC10 | PASS | trader: 「該当するデータはありません」; admin thấy `unit_price: 960 → 777`, `amount: 72000 → 58275` | [GIF](test-evidence/TC10_audit_log_access.gif) |

Phát hiện trong lúc test: trang chi tiết 完納奨励金 hiện 税係数 là `110.00000000000001/100` (lỗi số thực khi hiển thị; số tiền vẫn đúng). Đã sửa, xem dòng 17 trong [nhật ký sửa output AI](ai-fix-log.md).
