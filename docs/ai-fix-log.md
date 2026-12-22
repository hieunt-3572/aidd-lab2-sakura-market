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
| 18 | Duyệt đính chính **ghi đè** số lượng, đơn giá, thành tiền trên `trades` (vi phạm FR-CORR-02: bản ghi gốc phải giữ nguyên); trigger ngày đã chốt có cửa sau qua biến phiên `app.controlled_correction` | Đối chiếu RFP khi làm thiết kế LAB 4 (điểm lệch D01, D02) | Thêm bảng `trade_adjustments`: mỗi lần duyệt sinh 1 dòng đảo + 1 dòng ghi lại; `trades` không sửa được nữa; mọi màn hình, giao hàng, thanh toán, 参加上限 đọc giá trị hiệu lực; bỏ cửa sau. Test viết trước và fail trên code cũ; 5 lần cố tình đưa về logic cũ đều bị test bắt |
| 19 | Bản sửa số 18 vẫn có lỗi: bút toán có thể ghi vào ngày đã chốt hoặc ngày không tồn tại; màn hình đối soát cộng hai lần đính chính của giao dịch đã hủy; thứ tự dòng điều chỉnh dựa vào giờ tạo | Review độc lập lần 3 (7,5/10) | Khóa ngày ghi sổ bằng FK + trigger + cùng khóa với thao tác chốt ngày; không có ngày mở thì không cho duyệt; tách phần tổng hợp đối soát ra hàm có unit test; thêm cột thứ tự; gộp 2 migration thành 1. Thử chặn đính chính giao dịch đã thanh toán nhưng bỏ vì làm hỏng demo (dữ liệu tháng 11 đều đã thanh toán) → thay bằng hiển thị chênh lệch |

## Phần tôi (PL) tự review

### 1. Những quyết định tôi đưa ra (AI đề xuất, tôi chọn)

| Quyết định | Lý do |
|---|---|
| Phạm vi khoảng 25 màn hình (30/44 màn hình LAB 1), bỏ 14 màn hình như PIN, offline, thông báo, xuất kế toán | Trong 10 giờ, ưu tiên các luồng chứa bẫy nghiệp vụ (許可/承認, 参加上限, chốt ngày, 完納奨励金). Các phần bỏ ra phụ thuộc câu hỏi khách chưa trả lời (Q11, Q12, Q13) |
| Không dùng lại bài LAB 2 của thành viên khác dù cùng đề A | Prototype phải dựng từ danh sách màn hình LAB 1 của chính tôi, và LAB 4 phải đối chiếu với schema tôi tạo |
| Repo để public trong thời gian chấm (có lúc chuyển private rồi mở lại) | Repo chỉ có dữ liệu hư cấu và đã quét để chắc không có key hay mật khẩu. Không biết trước tài khoản GitHub của reviewer nên để public cho reviewer mở được; chấm xong có thể chuyển lại private |
| Cho phép AI tạo mật khẩu DB ngẫu nhiên và lấy key bằng CLI | Đây là project luyện tập. Cách này còn an toàn hơn copy tay, vì key không đi qua chat |
| Bắt buộc review độc lập trước khi public, và sửa hết lỗi review tìm ra trước khi deploy | Code động tới đăng nhập, phân quyền và migration, nếu public mà có lỗ hổng thì người lạ đọc được toàn bộ dữ liệu (lỗi số 11) |
| Kiểm thử trên trình duyệt chạy ở localhost (trừ TC01) | Extension không nhập mật khẩu trên tên miền thật. Chạy local còn giữ dữ liệu demo trên production sạch cho reviewer |
| Sửa luôn lỗi ghi đè khi đính chính (D01) trước khi nộp LAB 2, không để sang LAB 5 | Đây là yêu cầu kế toán cốt lõi của RFP (FR-CORR-02), reviewer sẽ đối chiếu. Để prototype ghi đè thì phần demo đính chính đang minh họa sai đúng chỗ khách quan tâm nhất |

### 2. Giả định nghiệp vụ tôi chấp nhận cho prototype, cần khách xác nhận

- **Q08:** bên mua gồm 仲卸, 売買参加者 và 買出人; việc 仲卸 bán lại cho 買出人 nằm ngoài hệ thống. Nếu khách trả lời khác thì bảng `participants` và luồng giao dịch phải đổi.
- **せり chỉ cho 仲卸 và 売買参加者:** theo cách vận hành chợ bán buôn Nhật, RFP không ghi rõ. Đã chặn ở DB, gỡ bỏ dễ nếu khách muốn khác.
- **Bảng tỷ lệ thưởng 0,2 / 0,3 / 0,5%** và hạn thanh toán 10 ngày là số giả định (Q03 chưa có trả lời).
- **Tách lô bị lỗi giao hàng (例外) khỏi số đã giao:** cho phép giao lại. Cần khách xác nhận quy trình xử lý hàng thiếu, hỏng.

### 3. Nhận xét về cách làm việc với AI

- **Build xanh không có nghĩa là app chạy được.** Lỗi số 8 (không ai đăng nhập được) qua hết typecheck, lint, build và unit test; chỉ lộ ra khi chạy thử app thật. Từ đó tôi yêu cầu có smoke test chạy qua HTTP trước khi deploy.
- **AI tự review chưa đủ.** Lỗi 10–16 (open redirect, tự đăng ký đọc được dữ liệu, tranh chấp khi 2 giao dịch cùng lúc) chỉ được tìm ra khi giao cho một agent review độc lập không biết quá trình làm. Lần sau tôi sẽ cho review độc lập ngay sau khi xong schema và phân quyền, không đợi đến cuối.
- **Test trên trình duyệt vẫn bắt được lỗi mà test tự động bỏ sót** (lỗi số 17, hiển thị thuế). Unit test kiểm tra số tiền đúng nhưng không kiểm tra chữ hiển thị.
- **AI hay viết test sai trước khi viết code sai** (lỗi số 9, test kỳ vọng sai cách RLS hoạt động). Khi test đỏ, phải đọc kỹ xem test sai hay code sai, không sửa test cho xanh.
- **Giới hạn của tôi:** tôi chưa tự đọc từng dòng SQL. Độ tin cậy dựa vào 3 lớp: 21 nhóm test luật ở DB, 2 vòng review độc lập, và 10 TC trên trình duyệt. Phần tôi tự kiểm tra là luồng nghiệp vụ trên màn hình và các giả định ở mục 2.
