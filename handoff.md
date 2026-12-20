# Handoff

## 1. Cập nhật lần cuối
- 2026-12-20, agent Claude Sonnet 5.5 (viết tài liệu), nhánh `main`, commit gần nhất `861c04e` (feat: apply brand logos, fix server-client serialization errors and add e2e smoke tests).
- Chưa commit: các file tài liệu mới (README.md, docs/*, handoff.md, .env.example), `Dockerfile` (sửa bởi agent khác), `.docker-build.txt`, `docs/briefs/`.

## 2. Mục tiêu
PTIT Student JobConnect: nền tảng tuyển dụng sinh viên qua bài toán thực tế (STUDENT, COMPANY, SCHOOL), AI chỉ gợi ý. Đặc tả đầy đủ: `PROMPT_TRIEN_KHAI.md`; mô tả sản phẩm: `PRODUCT.md`.

## 3. Hiện trạng
- Xong và chạy được: backend (modules, service, policy), API v1 (`src/app/api/v1/**`), worker (`src/worker`), AI so khớp, frontend 3 vai trò + trang công khai + 3D trang chủ, seed, Docker Compose (web, worker, postgres, redis, mailpit, minio), CI.
- Tài liệu: README.md, .env.example, docs/{API,DECISIONS,ERD,RUNBOOK}.md, docs/adr/0001-0005 đã viết xong (đối chiếu theo mã nguồn, chưa chạy lại ứng dụng để kiểm các lệnh Docker mới ghi).
- Chưa xong / chưa kiểm:
  - `docker compose build --no-cache` đầy đủ trên máy sạch và `docker compose up` sau thay đổi gần nhất.
  - Lighthouse trang chủ production (mục tiêu Performance ≥ 80 mobile, Accessibility ≥ 95).
  - E2E luồng đầy đủ (3 vai trò, nhà trường yêu cầu sửa, phúc tra): hiện chỉ có smoke (`tests/e2e/smoke-routes.spec.ts`, `smoke-detail.spec.ts`) và `screenshots.spec.ts`.
  - Test tải k6: chưa có `tests/load/` (Makefile `load-test` trỏ vào đó).
  - Rà soát ảnh chụp 375/1280 px của trang chủ và dashboard.
  - Hiệu chuẩn ngưỡng cosine: chưa chạy `make calibrate`; đang dùng mặc định 0,78 / 0,92.

## 4. Đã làm trong session này
- Viết/cập nhật: `README.md`, `.env.example` (thêm biến compose, `SCHOOL_ADMIN_PASSWORD`), `docs/DECISIONS.md`, `docs/ERD.md` (44 bảng), `docs/API.md` (thêm auth, health, student, company, uploads/files, matching, `request-reply`), `docs/RUNBOOK.md`, `docs/adr/0001..0005`, `handoff.md`. Không sửa mã nguồn.
- Kết quả kiểm tra (do session trước ghi nhận, không chạy lại trong session này): unit 257 test đạt; integration 175 test đạt (với `DATABASE_URL` trỏ `jobconnect_test`); E2E smoke đạt.
- Hạn chế: `agy` (Antigravity) hết quota nên các việc phụ giao qua công cụ có sẵn của agent.

## 5. Bước tiếp theo (theo ưu tiên)
1. Docker đang bật: `make run` (build `--no-cache`), seed (`docker compose exec -e NODE_ENV=development worker pnpm db:seed`), kiểm `/api/health`, đăng nhập 3 tài khoản demo.
2. Kiểm tra cảnh báo về `.env` và compose (mục 7) và sửa `.env.example`/README nếu đúng.
3. `make calibrate` sau khi worker tạo vector cho dữ liệu seed; ghi hai ngưỡng thật vào `docs/DECISIONS.md`.
4. Viết E2E: luồng đủ 3 vai trò (tạo → duyệt → ứng tuyển → lọc → nộp → chấm → xếp hạng → công bố), kịch bản nhà trường yêu cầu sửa, kịch bản phúc tra.
5. Lighthouse trang chủ bản production; sửa nếu dưới ngưỡng.
6. Viết script k6 vào `tests/load/` (đọc `BASE_URL` từ env), sinh dữ liệu lớn theo quy tắc ở `C:/Users/Admin/.claude/CLAUDE.md` mục 24, chạy `make load-test`.
7. Chụp và rà soát ảnh trang chủ + dashboard 3 vai trò ở 375 và 1280 px.
8. Gỡ `next-themes` khỏi `package.json` nếu xác nhận không dùng; ghim tag MinIO thay `latest`.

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
