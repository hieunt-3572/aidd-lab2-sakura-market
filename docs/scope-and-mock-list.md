# Phạm vi và danh sách mock

Đối chiếu với danh sách 44 màn hình trong hồ sơ LAB 1 (`04_画面一覧`).

## 1. Đã làm (30/44 màn hình LAB 1, gộp vào 25 route)

| Nhóm | Màn hình LAB 1 | Route |
|---|---|---|
| Chung | SCR-001 ログイン, SCR-003 ホーム | `/login`, `/` |
| Người tham gia | SCR-101 一覧, SCR-102 登録・詳細, SCR-103 状態変更 | `/participants`, `/participants/new`, `/participants/[id]` |
| Lô | SCR-201 受付, SCR-202 一覧, SCR-203 詳細, SCR-204 評価 | `/lots/new`, `/lots`, `/lots/[id]` |
| 相対取引 | SCR-301 入力, SCR-302 一覧, SCR-303 詳細, SCR-304 承認 | `/trades/new`, `/trades`, `/trades/[id]`, `/trades/approvals` |
| せり | SCR-311 結果登録, SCR-312 照会 | `/seri/new`, `/seri` |
| Đính chính | SCR-321 申請, SCR-322 承認 | `/trades/[id]`, `/corrections` |
| Giao hàng | SCR-401 一覧, SCR-402 記録, SCR-403 例外・保留 | `/deliveries`, `/deliveries/[tradeId]`, `/deliveries/holds` |
| Đối soát | SCR-501 日次照合, SCR-502 締め, SCR-504 入金日 | `/settlement`, `/payments` |
| 完納奨励金 | SCR-601 一覧, SCR-602 明細 | `/incentives`, `/incentives/[participantId]/[period]` |
| Quy chế | SCR-701 一覧, SCR-702 起票, SCR-703 承認・ロールバック | `/rules`, `/rules/new`, `/rules/[id]` |
| Kiểm toán, quản trị | SCR-901 監査ログ, SCR-A01 ユーザー一覧（chỉ xem）, SCR-A02 権限設定 | `/audit`, `/admin/users` |

## 2. Ngoài phạm vi prototype (14 màn hình)

| Màn hình LAB 1 | Lý do để ngoài | Bản thật cần gì |
|---|---|---|
| SCR-002 Chuyển user bằng PIN | Cần thiết bị dùng chung tại bến, phụ thuộc Q13 (MFA, máy dùng chung) chưa có trả lời | Phiên ngắn + PIN theo người, chính sách MFA |
| SCR-004 Thông báo, SCR-A05 Cài đặt thông báo | Không ảnh hưởng tới luật nghiệp vụ cần chứng minh | Hàng đợi thông báo, kênh gửi (mail, push) |
| SCR-104 Yêu cầu công khai thông tin (APPI) | Quy trình pháp lý, cần chính sách lưu trữ 7 năm | Luồng tiếp nhận yêu cầu, xuất dữ liệu cá nhân, sổ theo dõi |
| SCR-205 Sửa thuộc tính lô | Ít giá trị demo; số lượng lô đã khóa chỉ đổi qua giao dịch | Màn hình sửa có lý do + audit |
| SCR-503 Quản lý tranh chấp | Phụ thuộc quy trình của khách (chưa có trong RFP chi tiết) | Phiếu tranh chấp, liên kết đính chính |
| SCR-603 Điều chỉnh chênh lệch kỳ sau | Cần quy tắc của khách khi trả muộn sau khi đã tính thưởng (Q03) | Bút toán điều chỉnh kỳ sau |
| SCR-801 Xuất báo cáo, SCR-802 Xuất kế toán | Định dạng báo cáo và cách liên kết kế toán chưa chốt (Q11) | Mẫu PDF/CSV, liên kết hệ thống kế toán |
| SCR-A01 Tạo user | Tạo user bằng script/Supabase dashboard là đủ cho demo | Mời user qua email, khóa/mở tài khoản |
| SCR-A03 Lịch chợ | Ngày nghiệp vụ suy ra từ dữ liệu | Bảng lịch ngày mở/nghỉ chợ |
| SCR-A04 Master | Mặt hàng, đơn vị nhập tự do | Master mặt hàng, đơn vị, người gửi hàng |
| SCR-A06 Giám sát vận hành | Thuộc hạ tầng, không phải luật nghiệp vụ | Monitoring, cảnh báo khung 02:00–10:00 |
| SCR-A07 Điều hòa dữ liệu đồng bộ | Không làm chế độ offline (NFR-AVL-02, Q12) | Hàng đợi offline + xử lý xung đột |

## 3. Danh sách mock

Đăng nhập, database, RLS, API route, hàm và trigger đều **chạy thật** trên Supabase. Phần mock chỉ là dữ liệu và những giá trị khách chưa cung cấp:

| Phần mock | Lý do | Bản thật cần gì |
|---|---|---|
| Toàn bộ dữ liệu mẫu (12 người tham gia, ~120 lô, ~250 giao dịch, thanh toán) | Chương trình cấm dùng dữ liệu thật | Migrate 13 tháng lịch sử từ hệ thống cũ (Q06), bộ CSV mẫu của RFP phụ lục C |
| Bảng tỷ lệ thưởng (0,2% / 0,3% / 0,5%) và mức tiền từng bậc | Q03 chưa có trả lời | Bảng tỷ lệ chính thức của khách |
| Số ngày hạn thanh toán của từng người tham gia | Chưa có trong RFP | Điều khoản thanh toán theo hợp đồng từng người |
| Hạn mức 参加上限 theo ngày của 売買参加者 | Q22 chưa có trả lời | Hạn mức do 市場運営 cấp |
| 5 tài khoản demo dùng chung mật khẩu công khai | Để người review tự thử được | Tài khoản cá nhân, MFA, mời qua email |
| Dữ liệu demo ai cũng sửa được (kể cả tài khoản có quyền システム管理) | Người review cần thử đủ vai trò | Phân quyền theo người thật; môi trường demo tự reset định kỳ |
| Thanh toán nhập tay, luôn bằng đúng số tiền giao dịch (không trả một phần) | Liên kết ngân hàng/kế toán ngoài phạm vi | Đối soát sao kê ngân hàng, thanh toán một phần |
| Ngày "hôm nay" dùng giờ Tokyo của server; dữ liệu mẫu nằm trong 11–12/2026 | Không có lịch chợ | Lịch chợ, ngày nghiệp vụ do hệ thống mở/đóng |

## 4. Giả định đã dùng (khách chưa xác nhận)

- Bên bán luôn là 卸売業者; bên mua là 仲卸, 売買参加者 hoặc 買出人 (giả định Q08 của LAB 1). Bán lại 仲卸 → 買出人 không thuộc hệ thống.
- せり chỉ có 仲卸 và 売買参加者 tham gia (theo cách vận hành chợ bán buôn Nhật).
- Giao dịch bị 却下 chuyển sang 取消, không quay lại 下書き (FIG-012).
- Giao hàng hỏng/thiếu (例外) không tính vào số đã giao; giao lại được.
- Quy chế mới chỉ được duyệt khi ngày áp dụng từ ngày mai trở đi, để không làm đổi kết quả các kỳ đã chốt (RFP 11-04).
