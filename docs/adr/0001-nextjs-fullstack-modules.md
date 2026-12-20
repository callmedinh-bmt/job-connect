# ADR 0001: Next.js full-stack với modules / service / policy

- Trạng thái: chấp nhận
- Ngày: 2026-12-20

## Bối cảnh

Hệ thống có 3 vai trò, nhiều luồng nghiệp vụ (đăng bài toán, duyệt, ứng tuyển, chấm, phúc tra) và cần giao diện, API trong một dự án đồ án do ít người làm. Cần ranh giới rõ để nghiệp vụ không rải trong giao diện hoặc Route Handler, và để test được logic mà không dựng HTTP.

## Quyết định

- Dùng Next.js 16 (App Router, TypeScript strict) cho cả frontend và backend; một tiến trình `worker` riêng (BullMQ) chạy việc nền.
- Chia theo module nghiệp vụ trong `src/modules/<module>/`: `schema.ts` (Drizzle), `service.ts` (nghiệp vụ), `policy.ts` (phân quyền), `dto.ts` (Zod dùng chung client và server), `queries.ts` / `repository` cho truy vấn đọc.
- Route Handler (`src/app/api/v1/**`) chỉ bọc bằng `route()` (`src/lib/api.ts`): kiểm tra vai trò, đầu vào, giới hạn tần suất, gọi service, trả `{ data }` hoặc `{ error: { code, message, fields?, requestId } }`.
- Server Component gọi service trực tiếp, không gọi ngược HTTP vào chính ứng dụng.
- Lỗi nghiệp vụ là `AppError` với mã ổn định (`src/modules/common/errors.ts`).
- Giao diện dựa trên Untitled UI + React Aria, token màu ngữ nghĩa.

## Hệ quả

- Nghiệp vụ test được bằng unit và integration test không cần trình duyệt.
- Thêm một lớp (module) cho mỗi tính năng làm tăng số file, đổi lại ranh giới rõ.
- Web và worker dùng chung mã trong `src/` nên build image worker phải mang cả `src/` (xem `Dockerfile.worker`).
- Phụ thuộc Next.js 16 (đã có thay đổi so với bản cũ, ví dụ `proxy.ts` thay `middleware.ts`).
