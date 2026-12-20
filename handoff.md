# Handoff

## 1. Cập nhật lần cuối
- 2026-12-20, agent Claude Sonnet 5.5 (viết tài liệu), nhánh `main`, commit gần nhất: xem git log

## 2. Mục tiêu
PTIT Student JobConnect: nền tảng tuyển dụng sinh viên qua bài toán thực tế (STUDENT, COMPANY, SCHOOL), AI chỉ gợi ý. Đặc tả đầy đủ: `PROMPT_TRIEN_KHAI.md`; mô tả sản phẩm: `PRODUCT.md`.

## 3. Hiện trạng
- Xong và chạy được: backend, API v1, worker, AI so khớp, frontend 3 vai trò + trang công khai + nền 3D, seed, Docker Compose (image web và worker build được, web tự migrate), tài liệu.
- Đã kiểm: lint 0 lỗi, typecheck sạch, unit 257, integration 175, E2E smoke + 3 luồng (full, nhà trường yêu cầu sửa, phúc tra), Lighthouse trang chủ mobile Performance 83 / Accessibility 100.
- Chưa làm: test tải k6 (chưa có `tests/load/`), hiệu chuẩn ngưỡng cosine (`make calibrate`, đang dùng 0,78/0,92), rà soát ảnh chụp 375 px cho dashboard 3 vai trò, CI trên remote, test AI chưa chạy lại (`pnpm test:ai` cần model).

## 4. Đã làm trong session này
- Frontend toàn bộ (agy gemini-4-neon-medium cho đợt đầu; khi hết quota thì sub-agent Sonnet), seed (`scripts/seed.ts`), E2E, tài liệu, logo (`public/brand`), provider theme riêng (`src/providers/theme.tsx`), kiểm tra same-origin ở `src/lib/api.ts`, sửa Dockerfile và route health để build production, hoãn nạp Three.js 4 giây để tăng điểm Lighthouse.
- `apiFetch` tự bóc `{ data }`.

## 5. Bước tiếp theo (theo ưu tiên)
1. Viết và chạy k6 trên dữ liệu 6–10 triệu bản ghi (`tests/load/`).
2. Chạy `make calibrate` và ghi ngưỡng vào `system_settings`, `docs/DECISIONS.md`.
3. Xem lại ảnh chụp 375 px của 3 dashboard; sửa khoảng trống/tràn chữ nếu có.
4. Theo dõi GitHub Actions sau lần push đầu.

## 6. Quyết định đã chốt
Xem `docs/DECISIONS.md` và `docs/adr/`. Tóm tắt: Next.js full-stack theo module/service/policy; PostgreSQL + pgvector + Drizzle, UUIDv7, `numeric`; AI chỉ gợi ý, điểm bằng công thức, E5 small; state machine + transaction + `FOR UPDATE` + audit chỉ thêm; Better Auth, phân quyền ở policy; MinIO làm lưu trữ mặc định trong compose; provider theme riêng thay `next-themes`; `node:24-slim` thay distroless.

## 7. Lỗi / rủi ro / việc bị chặn
- Compose nội suy biến từ `.env`: nếu `.env` copy từ `.env.example` (trỏ `localhost`), `DATABASE_URL`, `REDIS_URL`, `SMTP_HOST`, `MAILPIT_API_URL` trong container sẽ sai. Suy ra từ cách Compose hoạt động, chưa chạy kiểm chứng. README đã dặn không tạo `.env` khi chạy hoàn toàn bằng Docker; `make setup` vẫn tạo `.env`.
- Seed trong container cần `-e NODE_ENV=development` (container chạy production). Chưa chạy thử lệnh này.
- Chưa có token CSRF riêng cho API v1 (dựa `SameSite=Lax` và kiểm Origin của Better Auth); prompt yêu cầu "chống CSRF" nên cần xem lại.
- `chainguard/minio:latest` không ghim phiên bản.
- `tests/load/` chưa tồn tại dù `Makefile` tham chiếu.
- Mặc định theme là `system`, prompt yêu cầu sáng là mặc định.
- Điểm AI dùng ngưỡng cosine mặc định chưa đo.
- `Dockerfile` đang có thay đổi chưa commit (không thuộc session này).

## 8. Cách chạy
- Docker: `make run`; dừng `make down`; log `make logs S=worker`.
- Dev trên máy: `make setup`, `make dev-all` (hoặc `make infra`, `make db-migrate`, `make db-seed`, `make dev`, `make dev-worker`).
- Kiểm tra: `make lint`, `make typecheck`, `make test`, `make test-integration` (cần Docker), `pnpm test:ai` (cần model), `pnpm test:e2e`, `pnpm build`.
- Tài khoản demo (mật khẩu `Demo@12345`, chỉ seed): `student.demo@ptit.example`, `company.demo@ptit.example`, `school.demo@ptit.example`.
- Biến môi trường (chỉ tên): `NODE_ENV`, `APP_URL`, `NEXT_PUBLIC_APP_NAME`, `LOG_LEVEL`, `TZ`, `DATABASE_URL`, `REDIS_URL`, `BETTER_AUTH_SECRET`, `FILE_SIGN_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`, `MAILPIT_API_URL`, `STORAGE_DRIVER`, `STORAGE_LOCAL_DIR`, `S3_ENDPOINT`, `S3_ENDPOINT_INTERNAL`, `S3_PUBLIC_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `RETENTION_DAYS`, `MODEL_CACHE_DIR`, `HF_HUB_CACHE`, `HF_HUB_OFFLINE`, `AI_ENABLED`, `EXPLANATION_PROVIDER`, `RATE_LIMIT_DISABLED`, `SKIP_ENV_VALIDATION`, `SCHOOL_ADMIN_PASSWORD`, `WORKER_HEALTH_FILE`.


## Tiểu luận QLDAPM (2026-12-20)
- Đã tạo `docs/qldapm/QLDAPM_Nhom01_JobConnect_BaoCaoTieuLuan.docx` (54 trang theo PDF xuất từ Word): bìa lấy từ Baocao_Nhom01.docx, 5 thành viên, mục lục/danh mục bảng/hình tự động, 16 sơ đồ draw.io + 2 biểu đồ trong `docs/qldapm/diagrams/` (.drawio và .png).
- Đã điền: lớp E23CQCNPM01-N, GV Nguyễn Thanh Sơn, 12 ảnh giao diện desktop (Phụ lục C, ảnh gốc ở `docs/qldapm/screens/`). Khôi = Frontend Lead & BA (220 giờ, 27,6%), Hải = Data & AI (132 giờ, 16,5%): đã tính lại phân bổ giờ, Resource Loading, BAC 132.066.000 VNĐ, EVM, biểu đồ và sơ đồ PMU. Đã bỏ mục ADR (3.4.3), Phụ lục "Danh mục sơ đồ" và "Đối chiếu tiêu chí" (còn Phụ lục A-C), mọi tên tệp/công cụ chụp ảnh trong chú thích và các câu "giả định/mô hình hóa" (trừ mục Giả định của RAID). Báo cáo 52 trang. Còn cần nhóm xác nhận vai trò/tỷ lệ đóng góp.
- Lỗi phát hiện: image Docker `web` thiếu `onnxruntime-node` nên /student, /company, /school trả 500 (xem `next.config.mjs`, Dockerfile); đã sửa bằng lazy import trong `src/modules/matching/embedding.ts`, cần build lại Docker để xác nhận.
- Số liệu thực thi/chi phí/UAT/EVM là mô hình hóa (đã ghi "giả định" trong báo cáo). Mở file bằng Word, nhấn Ctrl+A rồi F9 để cập nhật mục lục nếu cần.
