# LAB 5 — Backlog, GitHub Project và báo cáo tiến độ

- **Board thật:** https://github.com/users/hieunt-3572/projects/1 (private, liên kết với repo này)
- **Đầu vào:** thiết kế LAB 4 ([docs/design](../design/README.md)) và estimate LAB 1 (số giờ theo từng feature, đã nhân hệ số)
- Issue, tiêu đề và báo cáo viết bằng tiếng Nhật (team offshore làm việc với khách Nhật); file này là hướng dẫn bằng tiếng Việt.

## Cấu trúc backlog

| Cấp | Số lượng | Nội dung |
|---|---|---|
| Epic | 17 | Một epic cho mỗi nhóm chức năng F01–F17 của LAB 1 |
| Task | 71 | Một task cho mỗi feature (F01-01…), là con (sub-issue) của epic. Có **Story Points** và **見積(h)** |
| Subtask | 80 | Tách theo vai trò BE / FE / QA / INFRA, có **見積(h)**, **担当**, **実績(h)** |

Tổng: **554 SP / 5.989 giờ**, khớp với estimate LAB 1 (lệch vài giờ do làm tròn). Chi tiết theo sprint và epic: [backlog-summary.md](backlog-summary.md).

### Quy ước
- **Story point** đặt ở cấp task theo thang Fibonacci, quy từ tổng người-ngày: ≤2 → 1, ≤4 → 2, ≤6 → 3, ≤10 → 5, ≤16 → 8, ≤26 → 13, lớn hơn → 21. Subtask chỉ ghi giờ, không ghi SP, để velocity không bị đếm hai lần.
- **Khi nào tách subtask:** task thuộc sprint đang chạy (Sprint 1), hoặc task ≥ 13 SP, thì tách thành sub-issue ngay. Task còn lại ghi subtask dạng checklist kèm số giờ, sẽ tách khi lên kế hoạch sprint.
- **Field trên board:** Status (Todo / In Progress / In Review / Blocked / Done), Sprint, 種別, Story Points, 見積(h), 実績(h), 担当 (mã thành viên giả định BE1…, QA1…), Epic.
- **Gán việc:** issue Sprint 1 gán cho `hieunt-3572` (tài khoản GitHub duy nhất). Người làm thực tế ghi ở field 担当.
- Mỗi task có link tới screen spec của LAB 4 và danh sách điểm lệch **Dxx** mà task đó xử lý. 50/52 điểm lệch đã gắn vào task; D51 và D52 không làm.

## Task đặc thù nghiệp vụ (tách riêng)
21 task mang nhãn `jp-rule`, ví dụ:
- 完納奨励金 có 3 task riêng: F09-01 tính toán (trả trễ thì về 0), F09-02 tra cứu căn cứ tính, F09-03 chênh lệch sau khi khóa.
- 許可/承認 (F02-02, F02-03), 参加上限 (F02-05), maker≠checker (F04-04), せり chỉ cho 仲卸・売買参加者 (F05-01), đính chính bằng bút toán đảo (F06-01〜03), kiểm tư cách lại khi giao hàng (F07-04), phiên bản quy chế (F10-01〜03), ngày nghiệp vụ 02:00 (F15-01), lưu trữ 7 năm (F16-02).

## Sprint
4 sprint theo WBS LAB 1 (mỗi sprint 4 tuần, Sprint 4 dài 5 tuần). Sprint 1 từ 2027-02-08 đến 03-05: 18 task, 125 SP.

## Báo cáo Sprint 1 (sprint giả lập)
- [sprint-1-progress-report.md](sprint-1-progress-report.md): báo cáo tiến độ gửi khách, bằng tiếng Nhật, kèm [burndown](sprint-1-burndown.png).
- Kết quả giả lập: xong **99/125 SP (79%)**, 4 task chuyển sprint sau, thực tế vượt estimate +9,7%. Năng lực còn lại thiếu khoảng 76 SP (17%), nên báo cáo đề xuất tăng người hoặc lùi một phần chức năng P1.
- **Dữ liệu là giả lập:** trạng thái, giờ thực tế, ngày khách trả lời và lịch Tết 8–10/2 đều do script `simulate_sprint1_on_github_board.py` tạo, nhưng được ghi thật lên board: issue đã đóng, field đã cập nhật, task chuyển sprint có comment ghi lý do.
- **Đối chiếu số liệu (P2-11):** báo cáo được dựng bằng cách đọc lại số từ board qua GitHub API, rồi so với nhật ký hằng ngày dùng vẽ burndown. Nếu lệch, script dừng và không tạo báo cáo. Kết quả đối chiếu nằm ở mục 8 của báo cáo.

## Script (nằm ngoài repo, ở `aidd-lab-product-a/lab-5-backlog/`)
1. `build_backlog_from_lab1_estimate.py`: tạo `backlog.json` từ dữ liệu LAB 1.
2. `load_backlog_into_github_project.py`: tạo issue và sub-issue. Chạy lại không tạo trùng.
3. `configure_github_project_board.py`: tạo board, field và giá trị field.
4. `simulate_sprint1_on_github_board.py`: giả lập Sprint 1 trên board.
5. `build_sprint1_progress_report.py`: đọc board, vẽ burndown, viết báo cáo và đối chiếu số.
