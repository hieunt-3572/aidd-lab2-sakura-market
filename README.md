# 桜水産市場 取引管理 — Prototype (AIDD LAB 2, Product A)

Prototype hệ thống quản lý giao dịch cho chợ đầu mối thủy sản 桜水産市場, dựng từ hồ sơ đề xuất LAB 1.
**Toàn bộ dữ liệu là hư cấu.** Không có dữ liệu nghiệp vụ thật.

- Next.js 16 (App Router) + Supabase (Auth, Postgres, RLS) + Vercel
- Giao diện bằng tiếng Nhật (người dùng là nhân viên chợ Nhật). Tài liệu repo bằng tiếng Việt.
- URL demo: https://aidd-lab2-sakura-market.vercel.app
- Project Supabase: https://supabase.com/dashboard/project/bpplakfuuqwlnpghccul (region Tokyo, gói Free; chỉ thành viên project mở được dashboard)
- Tài liệu nộp LAB 2: [phạm vi và danh sách mock](docs/scope-and-mock-list.md) · [Quick Report](docs/quick-report.md) · [nhật ký sửa output AI](docs/ai-fix-log.md) · [kịch bản test trên trình duyệt](docs/browser-test-scenario.md)

> **App báo lỗi kết nối DB (đăng nhập lỗi, trang trắng, lỗi 500)?** Project Supabase gói Free tự tạm dừng sau khoảng 7 ngày không có truy cập. Chủ project mở link Project Supabase ở trên, bấm **Resume project**, chờ vài phút rồi tải lại trang. Reviewer gặp lỗi này thì nhắn tác giả để resume.

## Tài khoản demo

Mật khẩu chung: `Sakura-Demo-2026`

Các tài khoản này được giữ nguyên tới hết LAB 6 để reviewer dùng.

| Email | Vai trò | Dùng để thử |
|---|---|---|
| `demo-trader@example.com` | 取引担当・配送 | Tạo 相対取引, ghi kết quả せり, xin đính chính, ghi giao hàng |
| `demo-manager@example.com` | 取引責任者・照合責任者・規程承認 | Duyệt giao dịch, duyệt đính chính, chốt ngày, duyệt quy chế |
| `demo-settlement@example.com` | 照合事務・ルール管理 | Nhập ngày thanh toán, tính và lưu 完納奨励金, soạn quy chế mới |
| `demo-intake@example.com` | 受付・評価・配送 | Nhập lô, ghi đánh giá độ tươi |
| `demo-admin@example.com` | システム管理・参加者管理 | Đổi trạng thái người tham gia, gỡ giữ hàng, phân quyền, xem nhật ký kiểm toán |

Người chưa đăng nhập mở bất kỳ màn hình nào cũng bị chuyển về `/login`; API trả `401`. Đăng ký tài khoản mới đã tắt (tài khoản chỉ tạo bằng script).

Tài khoản demo dùng chung nên người thử trước có thể đã đổi dữ liệu (chốt ngày, đổi vai trò). Khôi phục: `npm run demo-users` trả lại vai trò; `npx supabase db reset --linked` đưa dữ liệu về seed ban đầu (xóa hết thay đổi).

## Kịch bản demo ngắn (khoảng 10 phút)

1. **許可 và 承認 là hai thứ khác nhau** — mở `参加者`: 仲卸 có căn cứ 許可, 売買参加者 có căn cứ 承認. 魚源 (M-03) đang 一時停止, 港町フーズ (B-03) đang 再審査中.
2. **Chặn giao dịch theo tư cách** — đăng nhập `trader`, `相対取引を登録`, chọn 魚源 hoặc 港町フーズ → bị từ chối kèm lý do. Chọn 料亭みなと (B-02) với số tiền lớn → bị chặn vì 参加上限.
3. **Người tạo không tự duyệt được** — giao dịch hợp lệ do `trader` tạo ở trạng thái 確認待ち. Đăng nhập `manager` để duyệt ở `取引承認`.
4. **せり chỉ ghi kết quả cuối** — `せり結果を記録`: danh sách người thắng chỉ có 仲卸 và 売買参加者.
5. **Ngày đã chốt không sửa trực tiếp** — mở giao dịch trước 12/11 → chỉ còn 訂正申請. Xin đính chính bằng `trader`, duyệt bằng `manager`; giá trị cũ còn trong lịch sử và `監査ログ`.
6. **Kiểm tư cách lần nữa lúc giao hàng** — `保留中の引渡し`: giao dịch T-20261210-0099 của 魚源 bị giữ. `admin` chỉ gỡ được sau khi đưa 魚源 về 有効.
7. **完納奨励金 = 0 nếu trễ một lần** — `完納奨励金`, kỳ 2026-11: 鮮魚 たなか (R-02) trễ một lần nên được 0円; người khác tính theo bậc × 110/100.

## Kiến trúc

```
Trình duyệt ──form POST / GET──▶ Next.js (Vercel)
                                   ├─ src/proxy.ts            chặn người chưa đăng nhập, làm mới session
                                   ├─ src/app/(app)/**        25 màn hình (Server Components, đọc qua RLS)
                                   └─ src/app/api/**          19 API route: kiểm input (zod) → gọi Supabase
                                          │
                                          ▼
                                   Supabase Postgres
                                   ├─ RLS: chỉ user đã đăng nhập đọc được, ghi theo vai trò
                                   ├─ Hàm SQL (RPC) cho thao tác có luật: create_trade, decide_trade, ...
                                   └─ Trigger: khóa ngày đã chốt, giữ hàng khi mất tư cách, audit log
```

Luật nghiệp vụ nằm ở **database** (RPC + trigger + RLS), không chỉ ở giao diện, nên gọi thẳng REST API của Supabase cũng không lách được.
Phần tính 完納奨励金 viết bằng TypeScript (`src/lib/domain/`) và có unit test; server tính lại từ đầu rồi mới lưu kết quả.

## Chạy local

```bash
npm install
cp .env.example .env.local     # điền giá trị từ Supabase (chú thích trong file)
npx supabase login
set -a; source .env.local; set +a
npx supabase link --project-ref <project-ref> --password "$SUPABASE_DB_PASSWORD"
npx supabase db push --linked --include-seed --password "$SUPABASE_DB_PASSWORD"   # tạo bảng + dữ liệu mẫu
npm run demo-users             # tạo 5 tài khoản demo
npm run dev                    # http://localhost:3000
```

Trước khi công khai URL, trên Supabase dashboard: **Authentication → Sign In / Providers → tắt "Allow new users to sign up"**. Kiểm tra: gọi đăng ký bằng anon key phải bị từ chối (smoke test có bước này khi chạy kèm biến môi trường Supabase).

Không có project Supabase: `npx supabase start` dựng bản cục bộ trong Docker (tự áp dụng migration và seed).

## Kiểm thử

| Lệnh | Nội dung | Kết quả gần nhất |
|---|---|---|
| `npm test` | Unit test (vitest): tính 完納奨励金, khi nào được lưu kết quả, tư cách 許可/承認, đường dẫn công khai, chống open redirect, ẩn lỗi DB thô, tổng hợp đối soát theo ngày | 64/64 pass |
| `npm run test:db` | Luật ở tầng DB trên Postgres tạm (Docker): RLS, người tạo ≠ người duyệt, khóa ngày đã chốt, đính chính bằng bút toán đảo (không ghi đè), giữ hàng, せり, thanh toán, quy chế, 2 giao dịch đồng thời | 21 nhóm pass |
| `bash scripts/http-smoke-test-local.sh <URL>` | Đi qua app thật trên Supabase cục bộ: chặn ẩn danh, đăng nhập, 25 màn hình, các luồng chính (gồm đính chính ngày đã chốt) | 65/65 pass |
| `npm run typecheck`, `npm run lint`, `npm run build` | Kiểu, lint, build | pass |
| [Kịch bản trên trình duyệt](docs/browser-test-scenario.md) | 10 TC chạy bằng Claude in Chrome, có GIF bằng chứng | 10/10 PASS |

## Thư mục

| Đường dẫn | Nội dung |
|---|---|
| `supabase/migrations/` | Schema, RLS, hàm và trigger (LAB 4 đối chiếu với DB diagram) |
| `supabase/seed.sql` | Dữ liệu mẫu hư cấu |
| `supabase/tests/` | Test luật ở tầng DB |
| `src/lib/domain/` | Luật nghiệp vụ thuần (có test) |
| `src/app/(app)/` | Màn hình |
| `src/app/api/` | API route |
| `docs/` | Phạm vi, danh sách mock, các bảng, nhật ký sửa output AI |

## Tài liệu nộp kèm

- [Phạm vi và danh sách mock](docs/scope-and-mock-list.md)
- [Các bảng trong database](docs/database-tables.md)
- [Nhật ký sửa output AI](docs/ai-fix-log.md)
- [Kịch bản kiểm thử trên trình duyệt](docs/browser-test-scenario.md)
