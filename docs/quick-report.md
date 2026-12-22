# Quick Report — LAB 2 (Product A: 桜水産市場)

**Cách làm:** Claude Code dựng prototype từ danh sách màn hình LAB 1 và RFP. Tôi chốt phạm vi, duyệt từng bước có rủi ro (đăng nhập, migration, public repo, deploy) và kiểm tra kết quả trên app thật. Chi tiết từng lỗi ở [ai-fix-log.md](ai-fix-log.md).

## 1. Công cụ và skill đã dùng
- **Claude Code (Opus) + skill `tkm:takumi`:** lên kế hoạch → viết code → test → review → commit. Viết toàn bộ code Next.js, migration SQL, seed và test.
- **Agent review độc lập:** một agent khác, không biết quá trình làm, review toàn bộ thay đổi. Chạy 3 vòng: trước khi public repo, sau khi sửa, và sau khi sửa lỗi đính chính (D01).
- **Supabase CLI, Vercel CLI, gh CLI:** tạo project, áp dụng migration, nạp biến môi trường, deploy, tạo repo. Key và mật khẩu DB đi thẳng từ CLI vào `.env.local`, không qua chat.
- **Claude in Chrome (extension):** tắt tự đăng ký trên Supabase dashboard, cài GitHub App của Vercel, chạy 10 TC trên trình duyệt và quay GIF bằng chứng ([browser-test-scenario.md](browser-test-scenario.md)).
- **Test:** Vitest (unit, gồm phần tính 完納奨励金), test luật nghiệp vụ trực tiếp trên DB (21 nhóm, có 2 phiên đồng thời), smoke test qua HTTP trên app thật.

## 2. Chỗ AI sinh sai, cách phát hiện và cách sửa
| # | AI sinh sai | Phát hiện bằng cách | Đã sửa |
|---|---|---|---|
| 1 | Lấy vai trò từ metadata do chính user sửa được → user tự cấp quyền admin | Soát thiết kế auth trước khi viết migration | Vai trò chỉ do admin gán |
| 2 | Proxy chặn luôn API đăng nhập → không ai đăng nhập được, dù typecheck, lint, build, unit test đều pass | Chạy thử app thật (smoke test HTTP) | Mở riêng API đăng nhập/đăng xuất, có test |
| 3 | Để mở đăng ký → người lạ tự đăng ký rồi đọc được toàn bộ dữ liệu | Review độc lập | Tắt đăng ký ở config và trên Supabase; smoke test kiểm tra |
| 4 | Mã giao dịch tính bằng `count + 1`, kiểm 参加上限 không khóa → 2 giao dịch cùng lúc trùng mã, vượt hạn mức | Review độc lập; test 2 phiên DB đồng thời tái hiện | Khóa theo ngày nghiệp vụ khi tạo và duyệt |
| 5 | Seed để 買出人 thắng せり (sai cách vận hành chợ bán buôn) | Đọc lại FR-SERI | Sửa seed, chặn ở DB |
| 6 | Duyệt đính chính ghi đè giao dịch gốc, vi phạm FR-CORR-02 | Đối chiếu RFP khi làm thiết kế LAB 4 | Giữ nguyên bản gốc, ghi bút toán đảo + ghi lại |
| 7 | Hiển thị thuế `110.00000000000001/100` | Test trên trình duyệt (TC09) | Làm tròn khi hiển thị, có unit test |

Tổng cộng 19 lỗi, đầy đủ trong [ai-fix-log.md](ai-fix-log.md). 8 lỗi do review độc lập tìm ra; không lỗi nào được "sửa" bằng cách nới lỏng test.

## 3. Số giờ thật đã dùng
| Tuần | Việc chính | Số giờ |
|---|---|---|
| 15–21/12/2026 | Chốt phạm vi, duyệt kế hoạch và các bước rủi ro, tạo tài khoản Supabase/Vercel, giao việc cho extension, kiểm thử trên app, đọc kết quả review, sửa D01 | 10 |
| | **Tổng** | **10** |

## 4. Rút ra
- Build xanh không có nghĩa là app chạy được: phải chạy thử app thật trước khi deploy (lỗi 2).
- AI tự review chưa đủ; agent review độc lập tìm ra các lỗ hổng bảo mật và tranh chấp đồng thời (lỗi 3, 4).
- Luật nghiệp vụ đặt ở DB (RPC, trigger, RLS) chứ không chỉ ở giao diện, nên gọi thẳng API cũng không lách được.
- Phần tôi chưa tự làm: đọc từng dòng SQL. Tôi dựa vào test DB, review độc lập và 10 TC trên trình duyệt (chi tiết ở mục "Phần tôi (PL) tự review" trong ai-fix-log).
