# Nhật ký sửa output AI

Code của prototype do Claude Code (Opus) viết theo hồ sơ LAB 1 và RFP. Bảng dưới ghi những chỗ AI làm sai, cách phát hiện và cách sửa.
Mọi lỗi đều được phát hiện bằng test hoặc bằng cách đọc lại RFP, không phải nhờ may mắn.

| # | AI làm sai gì | Phát hiện bằng cách nào | Đã sửa thế nào |
|---|---|---|---|
| 1 | Thiết kế ban đầu lấy vai trò từ `raw_user_meta_data` khi tạo user. User tự sửa được metadata của mình → tự cấp quyền admin | Soát lại thiết kế auth trước khi viết migration | Trigger chỉ tạo profile không có vai trò; vai trò do admin gán, và chỉ cột `roles`/`display_name` được phép update |
| 2 | `create_trade` không kiểm tư cách người mua, thiếu chức năng hủy giao dịch trước khi chốt | Đọc lại RFP 07-03: FR-AITAI-02 (từ chối khi người tham gia hết hiệu lực), FR-AITAI-03 (hủy có lý do, trả số lượng) | Thêm `buyer_block_reason` dùng chung cho lúc tạo, lúc duyệt và lúc giao hàng; thêm `cancel_trade` |
| 3 | Trigger kiểm số lượng giao hàng đọc `trades ... for update` dưới RLS → không thấy dòng nào → **bỏ qua kiểm tra mà không báo lỗi** | Test DB "không giao vượt số lượng" | Trigger chạy `security definer` và báo lỗi khi không tìm thấy giao dịch |
| 4 | Seed để 買出人 thắng せり, trái cách vận hành chợ bán buôn (せり chỉ có 仲卸 và 売買参加者) | Rà lại seed sau khi đọc FR-SERI | Sửa seed và thêm trigger chặn ở DB |
| 5 | Giao hàng lỗi (例外) bị cộng vào số đã giao → không giao lại được, và chặn sai việc đính chính | Soát luồng giao hàng khi viết màn hình SCR-402 | Chỉ tính các lần giao thành công |
| 6 | Bảng `incentive_results` cho người có vai trò 照合事務 ghi thẳng qua REST → có thể nhập số tiền thưởng tùy ý | Soát quyền ghi các bảng liên quan tiền | Bỏ quyền ghi trực tiếp; server tính lại rồi mới ghi bằng service role |
| 7 | Trạng thái người tham gia đổi được trực tiếp, không để lại lịch sử | Test DB | Chỉ đổi qua hàm `change_participant_status` (bắt buộc lý do, tự ghi lịch sử) |
| 8 | Proxy chặn luôn `/api/auth/login` → **không ai đăng nhập được**. Typecheck, lint, build và unit test đều pass | Chạy thử app thật trên Supabase cục bộ (smoke test HTTP) | Tách `isPublicPath` có test riêng; mở `/api/auth/login` và `/api/auth/logout` |
| 9 | Test ban đầu cho rằng UPDATE vào ngày đã chốt sẽ báo lỗi; thực tế RLS lọc mất dòng nên câu lệnh "thành công" mà không đổi gì | Test DB fail | Test kiểm cả hai tầng: user không sửa được (RLS) và trigger vẫn chặn khi có quyền ghi |
| 10 | `safeRelativePath` chỉ chặn `//` và `\`; chuỗi `/<tab>/evil.com` vẫn lọt vì trình duyệt bỏ ký tự tab → chuyển hướng ra trang ngoài sau khi đăng nhập | Review độc lập (agent khác, không xem quá trình làm) | Từ chối ký tự điều khiển, parse URL và bắt buộc cùng origin; thêm test tab/xuống dòng |
| 11 | Đăng ký tài khoản để mở → người lạ tự đăng ký rồi đọc được toàn bộ dữ liệu (RLS chỉ yêu cầu "đã đăng nhập") | Review độc lập | Tắt đăng ký ở config và trên Supabase; smoke test kiểm tra đăng ký bị từ chối |
| 12 | Mã giao dịch/mã lô tính bằng `count + 1`, hạn mức 参加上限 kiểm tra không khóa → 2 giao dịch cùng lúc trùng mã hoặc vượt hạn mức | Review độc lập; test 2 phiên DB đồng thời tái hiện lỗi trùng mã | Khóa theo ngày nghiệp vụ (advisory lock) khi tạo giao dịch và duyệt đính chính |
| 13 | Duyệt đính chính tăng số tiền mà không kiểm lại hạn mức; không cập nhật trạng thái lô; nhận số lượng 0 hoặc rỗng | Review độc lập | Kiểm lại tư cách và hạn mức khi số tiền tăng, cập nhật trạng thái lô, kiểm giá trị đầu vào |
| 14 | Bán được lô chưa đánh giá, bán khi 卸売業者 bị dừng, ngày giao dịch tương lai; hủy được giao dịch đã có thanh toán | Review độc lập | Thêm các điều kiện vào `create_trade` và `cancel_trade` |
| 15 | Lưu 完納奨励金 ngay khi hết tháng → người mua còn trong hạn thanh toán bị ghi 0 như kết quả cuối | Review độc lập | Chỉ cho lưu khi mọi giao dịch chưa trả đã quá hạn và không còn giao dịch đang đính chính |
| 16 | Lỗi DB thô (tên constraint, thông điệp RLS) hiện thẳng cho người dùng | Review độc lập | Chỉ hiện thông điệp nghiệp vụ do hàm SQL đưa ra; lỗi khác đổi thành câu chung, ghi log phía server |
| 17 | Hiển thị 税係数 bằng `tax_factor * 100` → `110.00000000000001/100` do sai số dấu phẩy động | Kiểm thử trên trình duyệt (TC09) | Thêm `formatTaxFactor` làm tròn khi hiển thị, có unit test |

## Phần tôi (PL) tự review

_(Điền sau khi tự chạy thử: chỗ nào AI hiểu sai nghiệp vụ, chỗ nào tôi quyết định khác AI, và lý do.)_
