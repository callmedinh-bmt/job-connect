# PTIT Student JobConnect

Nền tảng tuyển dụng sinh viên qua bài toán thực tế của doanh nghiệp. Doanh nghiệp gửi tin kèm một bài toán, nhà trường duyệt, sinh viên ứng tuyển và làm bài, doanh nghiệp chấm theo tiêu chí đã công bố, xếp hạng rồi chọn người. Tên ngắn trên giao diện: **JobConnect** (biến `NEXT_PUBLIC_APP_NAME`).

> Đồ án môn Quản lý dự án phần mềm, không phải trang chính thức của Học viện.

Có 3 vai trò: `STUDENT`, `COMPANY`, `SCHOOL` (quản trị hệ thống thuộc `SCHOOL`). AI chỉ gợi ý điểm phù hợp, không tự chấm, không tự loại ứng viên.

## Kiến trúc

| Thành phần | Công nghệ |
|---|---|
| Web (frontend + API) | Next.js 16 App Router, TypeScript strict, Untitled UI React, Tailwind CSS v4, React Aria, Three.js (chỉ trang chủ và đăng nhập) |
| Cơ sở dữ liệu | PostgreSQL 17 + pgvector, Drizzle ORM, migration SQL trong `drizzle/` |
| Redis | Cache, giới hạn tần suất, phiên đăng nhập, hàng đợi BullMQ |
| Đăng nhập | Better Auth (email + mật khẩu, phiên lưu PostgreSQL và Redis) |
| Worker | Tiến trình BullMQ riêng (`src/worker`): email, scheduler, nhắc hạn, xóa dữ liệu hết hạn lưu, xuất Excel, embedding và điểm AI |
| AI so khớp | `Xenova/multilingual-e5-small` (384 chiều) qua `@huggingface/transformers` chạy trong worker, vector lưu pgvector (HNSW) |
| Lưu file | `StorageDriver`: MinIO/S3 (mặc định trong compose) hoặc thư mục cục bộ |
| Email | Nodemailer; dev dùng Mailpit |

Mã nguồn theo module: `src/modules/<module>/{schema,service,policy,dto,...}.ts`. Route Handler (`src/app/api/v1/**`) chỉ kiểm tra đầu vào, gọi service, trả `{ data }` hoặc `{ error }`. Phân quyền theo từng bản ghi nằm ở `policy.ts` tầng service; `src/proxy.ts` chỉ chuyển hướng. Xem `docs/adr/`.

Dịch vụ Docker Compose: `web` (:3000), `worker`, `postgres` (:5432), `redis` (:6379), `mailpit` (:8025), `minio` (API :9000, console :9001).

## Chạy bằng Docker (khuyến nghị)

Yêu cầu: Docker Desktop, `make`, `pnpm`, Node.js 24.

```bash
make run        # build --no-cache rồi chạy toàn bộ; web tự chạy migration khi khởi động
# hoặc: docker compose build --no-cache && docker compose up -d
make ps         # trạng thái
make logs S=worker
make down       # dừng, giữ dữ liệu
```

Mở http://localhost:3000. Hộp thư thử: http://localhost:8025. MinIO console: http://localhost:9001.

**Lưu ý `.env`:** Compose dùng `.env` ở gốc để nội suy biến (`${DATABASE_URL:-...}`). `.env.example` trỏ `localhost` (dành cho chạy dev trên máy), nên khi chạy toàn bộ bằng Docker đừng tạo `.env` từ file mẫu, hoặc xóa các biến `DATABASE_URL`, `REDIS_URL`, `SMTP_HOST`, `MAILPIT_API_URL` trong đó (đã kiểm chứng khi chạy stack ở cổng 3100 với các biến này ghi đè qua môi trường).

### Dữ liệu mẫu (seed)

Seed bị chặn khi `NODE_ENV=production` mà container mặc định chạy production, nên truyền `NODE_ENV` khi chạy:

```bash
docker compose exec -e NODE_ENV=development worker pnpm db:seed
```

Chạy lại nhiều lần không lỗi và không nhân đôi dữ liệu. Tài khoản demo (mật khẩu `Demo@12345`, chỉ tồn tại trong dữ liệu seed):

| Vai trò | Email |
|---|---|
| Sinh viên | `student.demo@ptit.example` |
| Doanh nghiệp | `company.demo@ptit.example` |
| Nhà trường | `school.demo@ptit.example` |

### Tạo tài khoản nhà trường (SCHOOL)

Đăng ký công khai chỉ cho `STUDENT` và `COMPANY`. Tài khoản `SCHOOL` tạo bằng CLI; mật khẩu sinh ngẫu nhiên và in ra một lần (hoặc đặt bằng biến `SCHOOL_ADMIN_PASSWORD`, tối thiểu 8 ký tự):

```bash
make school-admin EMAIL=admin@school.local NAME="Quan tri vien"   # dev trên máy
docker compose exec worker pnpm create-school-admin --email admin@school.local --name "Quan tri vien"   # trong Docker
```

## Chạy dev trên máy

```bash
make setup      # tạo .env từ .env.example và pnpm install
make dev-all    # chạy postgres/redis/mailpit/minio (Docker), migrate, rồi web + worker trên máy
# hoặc từng phần:
make infra && make db-migrate && make db-seed
make dev        # web :3000      |  make dev-worker   # worker
```

Tải model embedding về `MODEL_CACHE_DIR` (cần khi chạy worker trên máy): `make model`. Danh sách lệnh đầy đủ: `make` hoặc đọc `Makefile`.

## Lệnh kiểm tra

| Lệnh | Tác dụng |
|---|---|
| `pnpm lint` / `make lint` | ESLint |
| `pnpm typecheck` / `make typecheck` | TypeScript `tsc --noEmit` |
| `pnpm test` / `make test` | Unit test (Vitest) |
| `make test-integration` | Integration test với PostgreSQL + Redis thật: bật `docker-compose.test.yml`, đặt `DATABASE_URL` trỏ `jobconnect_test`, `STORAGE_DRIVER=local` rồi chạy `pnpm test:integration` |
| `pnpm test:ai` | Test AI, cần model; chạy trong container: `docker compose run --rm worker pnpm test:ai` |
| `pnpm test:e2e` | Playwright E2E (cần app đang chạy) |
| `make check` | lint + typecheck + test |
| `pnpm build` | Build production |
| `make calibrate` | Hiệu chỉnh ngưỡng cosine AI (xem `docs/RUNBOOK.md`) |
| `make load-test K6_SCRIPT=<file>` | k6 trong Docker, đọc script từ `tests/load/` (thư mục này chưa có script k6) |

CI (`.github/workflows/ci.yml`): lint, typecheck, unit test, build.

## Cấu trúc thư mục

```
src/app/            trang (public, auth, student, company, school) và api/v1 (Route Handlers)
src/modules/        identity, org, student, company, challenge, application, submission, grading,
                    matching, interview, notification, audit, report, school, files, common
src/components/     base/ (Untitled UI), shared/, shell/, three/ và component theo màn hình
src/lib/            db, redis, queue, storage, mailer, logger, env, auth, api, session
src/worker/         tiến trình BullMQ (handlers/: ai, export, mail, retention, scheduler)
drizzle/            migration SQL (extensions, schema, constraints/triggers)
scripts/            migrate, seed, create-school-admin, download-model, calibrate-matching
tests/              ai/, integration/, e2e/ (unit test nằm cạnh mã nguồn *.test.ts)
docs/               API, DECISIONS, ERD, RUNBOOK, adr/, design/
docker/             entrypoint web và worker
```

## Tài liệu

- `docs/API.md`: danh sách endpoint `/api/v1`
- `docs/ERD.md`: sơ đồ quan hệ (Mermaid) và ràng buộc
- `docs/DECISIONS.md`: các quyết định tự chọn
- `docs/RUNBOOK.md`: cài đặt, sao lưu, khôi phục, rollback, sự cố
- `docs/adr/`: 5 bản ghi quyết định kiến trúc
- `handoff.md`: trạng thái hiện tại để bàn giao

## Trạng thái các mục điều kiện hoàn thành

| Mục | Trạng thái |
|---|---|
| `docker compose up` chạy đủ dịch vụ, tự migrate | Đạt: `docker compose build --no-cache web worker` thành công, `web` tự migrate và `/api/health` trả 200 |
| lint, typecheck, test, build | Đạt: lint 0 lỗi (4 cảnh báo), typecheck sạch, unit 257, integration 175 (`DATABASE_URL` trỏ `jobconnect_test`), `next build` trong Docker thành công. CI GitHub Actions chưa chạy trên remote |
| E2E | Đạt: smoke (route, trang chi tiết) và 3 kịch bản luồng (`flow-full`, `flow-school-changes`, `flow-appeal`). Chạy từng file một: giới hạn đăng nhập 30 lần/phút có thể làm test liền nhau fail |
| Đăng nhập 3 tài khoản demo, mở mọi mục menu không lỗi | Đã kiểm bằng E2E smoke |
| Luồng thật tạo → duyệt → ứng tuyển → lọc → nộp → chấm → xếp hạng → công bố | Đạt ở integration và E2E (`tests/e2e/flow-full.spec.ts`) |
| AI: % phù hợp kèm giải thích, lọc điểm tiềm năng, tắt AI vẫn chạy | Đã triển khai; ngưỡng cosine đang dùng giá trị mặc định, chưa chạy `make calibrate` |
| Test k6, Lighthouse (Performance ≥ 80 mobile, Accessibility ≥ 95) | Lighthouse trang chủ production (mobile): Performance 83, Accessibility 100. k6: chưa viết và chưa chạy |
| Ảnh chụp trang chủ và dashboard 375/1280 px | `tests/e2e/screenshots.spec.ts` ghi vào `.screens/`; đã xem lại 1280 px của trang chủ, đăng nhập và 3 dashboard, 375 px của trang chủ |
| Tài liệu | Đủ file theo danh sách |
