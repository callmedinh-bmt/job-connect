# ADR 0005: Better Auth, phiên PostgreSQL + Redis, phân quyền ở policy

- Trạng thái: chấp nhận
- Ngày: 2026-12-20

## Bối cảnh

Cần đăng nhập email + mật khẩu an toàn, phiên đọc nhanh, và đặc biệt phải chặn truy cập chéo dữ liệu (IDOR) giữa sinh viên, doanh nghiệp và nhà trường. Kiểm tra ở layout hoặc middleware dễ bị bỏ sót khi có route mới.

## Quyết định

- Better Auth (`src/lib/auth.ts`) với email + mật khẩu, bắt buộc xác minh email, đặt lại mật khẩu qua email (gửi bằng job `mail.send`). Băm mật khẩu theo mặc định của Better Auth. Phiên 7 ngày, làm mới sau 1 ngày; cookie `HttpOnly`, `SameSite=Lax`, `Secure` ở production.
- Phiên lưu ở PostgreSQL (`sessions`, nguồn sự thật) và Redis (`secondaryStorage`, đọc nhanh); Redis lỗi thì quay về PostgreSQL. Rate limit của Better Auth cũng dùng Redis.
- Đăng ký công khai chỉ cho `STUDENT` và `COMPANY` (schema đăng ký chỉ chấp nhận `STUDENT` hoặc `COMPANY`; trường `role` của Better Auth đặt `input: false`). Tài khoản `SCHOOL` tạo bằng CLI hoặc do `SCHOOL` tạo cán bộ; không có mật khẩu mặc định ngoài dữ liệu seed.
- Phân quyền theo từng bản ghi nằm ở `policy.ts` của mỗi module, gọi từ service. `route()` chỉ kiểm vai trò thô; `src/proxy.ts` và layout chỉ chuyển hướng (UX), không phải lớp bảo vệ. Actor (`src/lib/session.ts`) mang `role`, `studentId`, `memberships` (vai trò trong doanh nghiệp: `OWNER`, `RECRUITER`, `REVIEWER`).
- Có integration test riêng cho IDOR (`tests/integration/idor.test.ts`).
- Bảo vệ bổ sung: header bảo mật và CSP (`next.config.mjs`), rate limit theo route, tệp kiểm theo nội dung và tải qua đường dẫn ký có hạn, link chỉ `https`, nội dung soạn thảo được làm sạch (`sanitize-html`, `src/components/challenge/sanitize.ts`).

## Hệ quả

- Route mới không tự động an toàn: phải gọi service có policy; review cần kiểm điều này.
- Phụ thuộc Better Auth (cập nhật phiên bản cần xem lại `secondaryStorage` và schema bảng `users`, `sessions`, `accounts`, `verifications`).
- Người dùng chưa xác minh email không đăng nhập được; cần SMTP/Mailpit hoạt động.
- Chống CSRF dựa vào cookie `SameSite=Lax` và kiểm Origin của Better Auth; API v1 chưa có token CSRF riêng (ghi ở `handoff.md`).
