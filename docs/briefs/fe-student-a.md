Đọc docs/briefs/frontend-common.md trước (bắt buộc). Model quota Claude đã hết nên bạn là Gemini; tuân thủ đúng brief.

# Việc: Sinh viên - tổng quan, hồ sơ, cài đặt (Operate)
File được sửa/tạo: src/app/student/page.tsx, src/app/student/profile/page.tsx, src/app/student/profile/loading.tsx, src/app/student/settings/page.tsx, src/components/student/** (mới).
Yêu cầu (PROMPT_TRIEN_KHAI.md mục 9.2 — đọc kỹ):
- /student (Tổng quan): dữ liệu từ getStudentDashboard hoặc tương đương trong src/modules/report/dashboards.ts (đọc file). Hiện: tiến độ hồ sơ (progress + việc cần bổ sung kèm link), đơn theo trạng thái, hạn nộp gần nhất (đếm ngược), bài toán phù hợp nhất kèm % (AiScore) và lý do, kỹ năng thiếu hay gặp nhất, điểm trung bình theo nhóm tiêu chí (RadarCard), lịch phỏng vấn, hoạt động gần đây. Bố cục có thứ bậc, không để một lưới thẻ số giống nhau.
- /student/profile: thông tin học tập, MSSV, khoa, ngành (select từ danh mục), GPA tùy chọn, mục tiêu, kỹ năng có mức độ (thêm/sửa/xóa, đánh dấu bằng chứng), dự án (CRUD, link GitHub https), chứng chỉ, nhiều phiên bản CV (tải lên qua /api/v1/student/cvs, đặt mặc định, xóa), nút "Xem trước như doanh nghiệp thấy" (previewAsCompany / route tương ứng), thanh % hoàn thiện hồ sơ (src/modules/student/completeness.ts). Chia tab/mục; tự lưu nháp form dài. Các route: src/app/api/v1/student/**.
- /student/settings: quản lý đồng ý dữ liệu, bật/tắt chia sẻ kết quả bài trước cho doanh nghiệp, bật/tắt hiển thị điểm AI cho doanh nghiệp (kèm giải thích tác động), tùy chọn thông báo (notifications/preferences), tải dữ liệu cá nhân (GET /api/v1/student/data), xóa dữ liệu cá nhân (ConfirmDialog nghiêm túc, nhập xác nhận).
- Đọc các service student/identity để biết dữ liệu và route. Điều hướng menu: /student/challenges phải trỏ tới /challenges (làm một trang chuyển hướng src/app/student/challenges/page.tsx redirect('/challenges') — bạn tạo file này).

Tiêu chí hoàn thành: pnpm typecheck và pnpm lint không lỗi trong file của bạn; mọi trang có đủ trạng thái loading/rỗng/lỗi; không dữ liệu giả. Kết quả trả về: tóm tắt file đã tạo + vấn đề còn lại (ngắn).
