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

_(Điền sau khi chạy: PASS/FAIL từng TC, mã giao dịch đã tạo, file ảnh/GIF bằng chứng trong `docs/test-evidence/`.)_
