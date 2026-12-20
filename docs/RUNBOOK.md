# Runbook vận hành

Lệnh dùng `docker compose` (hoặc `make`) từ thư mục gốc dự án. Mọi giá trị mật khẩu trong `docker-compose.yml` sau `:-` chỉ dành cho dev.

## 1. Cài đặt

1. Cài Docker Desktop, Node.js 24, pnpm 11 (`corepack enable`), make.
2. Chạy bằng Docker: `make run` (build `--no-cache` rồi `up -d`). Web tự chạy migration khi khởi động (`docker/entrypoint-web.sh`).
3. Seed dữ liệu mẫu (chỉ dev): `docker compose exec -e NODE_ENV=development worker pnpm db:seed`.
4. Tạo tài khoản SCHOOL đầu tiên: `docker compose exec worker pnpm create-school-admin --email <email> --name "<tên>"` (in mật khẩu một lần; hoặc đặt `SCHOOL_ADMIN_PASSWORD`).
5. Kiểm tra: `curl http://localhost:3000/api/health` → `{"status":"ok","db":"ok","redis":"ok",...}`.

Cổng mặc định: web 3000, postgres 5432, redis 6379, mailpit UI 8025 / SMTP 1025, MinIO API 9000 / console 9001. Đổi bằng `APP_PORT`, `POSTGRES_PORT`... (xem `.env.example`).

## 2. Cấu hình

- Biến môi trường được kiểm bằng Zod khi khởi động (`src/lib/env.ts`); thiếu hoặc sai thì tiến trình dừng và in tên biến. Danh sách ở `.env.example`.
- Production bắt buộc đặt riêng: `BETTER_AUTH_SECRET`, `FILE_SIGN_SECRET` (≥ 32 ký tự, ví dụ `openssl rand -base64 32`), `DATABASE_URL`, `REDIS_URL`, `SMTP_*`, `MAIL_FROM`, `APP_URL`, mật khẩu PostgreSQL và MinIO (`POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD`), `S3_PUBLIC_ENDPOINT` trỏ địa chỉ trình duyệt truy cập được.
- Khi chạy bằng compose, đừng để `.env` chứa `DATABASE_URL`/`REDIS_URL`/`SMTP_HOST`/`MAILPIT_API_URL` trỏ `localhost` (compose dùng `.env` để nội suy biến cho container).
- Cài đặt nghiệp vụ nằm ở bảng `system_settings` (sửa qua `PATCH /api/v1/school/settings` hoặc trang Quản trị): giờ làm tối đa, hạn công bố kết quả, cửa sổ phúc tra, ngày lưu hồ sơ, ngưỡng cosine, trọng số AI, bật/tắt AI.
- Công tắc tắt AI: `AI_ENABLED=false` (hạ tầng) hoặc `match.enabled` trong `system_settings` (trang Giám sát AI). Tắt thì mọi luồng khác vẫn chạy.

## 3. Migration

- Migration là SQL trong `drizzle/` (`0000_extensions`, `0001_schema`, `0002_constraints_and_triggers`), áp bằng `scripts/migrate.ts`.
- Tự chạy khi `web` khởi động. Chạy tay: `make db-migrate` (trên máy) hoặc `docker compose exec web sh -c 'NODE_PATH=/opt/migrator/node_modules tsx scripts/migrate.ts'`.
- Sinh migration mới từ schema: `make db-generate`, đọc lại SQL, commit. Không sửa tay database.
- `0000` bật extension `vector`, `unaccent`, `pg_trgm`; image phải là `pgvector/pgvector`.

## 4. Seed

`pnpm db:seed` từ chối chạy khi `NODE_ENV=production`. Chạy lại nhiều lần an toàn (mốc thời gian lưu ở `system_settings.seed.anchor`, bản ghi đã có bị bỏ qua). Seed không tạo vector AI: worker tạo khi hồ sơ/bài toán đổi (job `embed.*`), hoặc `make calibrate` tạo vector còn thiếu rồi đo ngưỡng.

Reset database dev (xóa dữ liệu, hỏi xác nhận): `make db-reset`. Xóa cả volume: `make nuke`.

## 5. Sao lưu và khôi phục

Dữ liệu nằm ở 5 volume: `pgdata` (PostgreSQL), `redisdata`, `miniodata` (tệp CV, bài nộp, xuất Excel), `storage` (tệp khi dùng driver `local`), `models` (model embedding, tải lại được).

**PostgreSQL (nguồn sự thật, bắt buộc sao lưu):**

```bash
# Sao lưu (định dạng custom, nén)
docker compose exec -T postgres pg_dump -U jobconnect -d jobconnect -Fc > backup-$(date +%Y%m%d-%H%M).dump

# Khôi phục vào database trống
docker compose stop web worker
docker compose exec -T postgres psql -U jobconnect -d postgres -c "DROP DATABASE IF EXISTS jobconnect WITH (FORCE)" -c "CREATE DATABASE jobconnect"
docker compose exec -T postgres pg_restore -U jobconnect -d jobconnect --no-owner < backup-YYYYMMDD-HHMM.dump
docker compose start web worker
```

Dump đã gồm extension và trigger. Lệnh `DROP DATABASE` là thao tác phá hủy: chỉ chạy sau khi đã có bản sao lưu đọc được (`pg_restore --list <file>`). Kiểm tra khôi phục: đăng nhập, mở một bài toán, `SELECT count(*) FROM audit_logs`.

**MinIO / tệp:** sao chép volume `miniodata` (hoặc `storage` nếu dùng driver `local`) bằng một container tạm:

```bash
docker run --rm -v jobconnect_miniodata:/data -v "$PWD":/backup alpine tar czf /backup/miniodata.tgz -C /data .
docker run --rm -v jobconnect_miniodata:/data -v "$PWD":/backup alpine sh -c "cd /data && tar xzf /backup/miniodata.tgz"
```

(Tên volume có tiền tố là tên thư mục dự án; xem `docker volume ls`.) Sao lưu PostgreSQL và tệp cùng thời điểm để khóa tệp (`file_key`) khớp.

**Redis:** chỉ chứa cache, phiên, hàng đợi (AOF bật). Mất Redis thì người dùng phải đăng nhập lại và job chưa chạy bị mất; trạng thái nghiệp vụ vẫn đúng vì scheduler quét lại theo mốc giờ trong PostgreSQL. Sao lưu `redisdata` nếu cần giữ hàng đợi.

## 6. Rollback

1. **Mã nguồn / image:** build và gắn tag theo commit (ví dụ `docker build -t jobconnect-web:<sha> .`), giữ ít nhất tag phiên bản trước. Rollback: đưa compose về image tag cũ rồi `docker compose up -d web worker`. (Compose hiện build từ mã nguồn; muốn rollback bằng tag cần đẩy image lên registry và đổi `build:` thành `image:`.)
2. **Migration:** drizzle ở dự án này chỉ tiến (không có migration lùi tự động). Trước mỗi lần nâng cấp có migration mới: chụp `pg_dump` (mục 5). Nếu cần lùi: dừng `web`/`worker`, khôi phục dump, rồi chạy image cũ. Viết migration theo hướng tương thích ngược (thêm cột/bảng trước, xóa sau một phiên bản) để image cũ vẫn chạy được với schema mới.
3. **Cài đặt AI:** trọng số tạo phiên bản mới ở `algorithm_versions` (có lý do, không sửa điểm cũ). Muốn quay lại, tạo phiên bản mới với trọng số cũ. Ngưỡng cosine: đặt lại `match.cosineLow`/`match.cosineHigh` (mặc định 0,78 / 0,92).

## 7. Worker và hàng đợi

- Xem log: `make logs S=worker` (JSON, có `jobId`, `jobName`, `attempt`). Health: tệp `/tmp/worker-alive` cập nhật mỗi 15 giây.
- Hàng đợi `jobconnect` gồm: `mail.send`, `scheduler.tick` (mỗi 60 giây), `embed.profile`, `embed.challenge`, `match.compute`, `match.recompute-challenge`, `export.excel`, `retention.purge`. Mỗi job thử lại tối đa 5 lần (backoff mũ, 5 giây đầu); job hỏng được giữ lại để điều tra.
- Xem job hỏng: `GET /api/v1/school/queue` (đếm theo trạng thái và tối đa 50 job hỏng, đã ẩn dữ liệu nhạy cảm) hoặc `docker compose exec redis redis-cli` rồi `ZRANGE bull:jobconnect:failed 0 -1`.
- Job hỏng do lỗi tạm (SMTP, MinIO, Redis): sửa nguyên nhân rồi `docker compose restart worker`; job idempotent nên chạy lại an toàn. Với `scheduler.tick`, tick sau tự bù. Job hỏng do dữ liệu (ví dụ `export.excel` với tham số sai): xem `export_jobs.error`, tạo lại yêu cầu xuất.
- Hàng đợi tắc: kiểm tra Redis (`redis-cli ping`), số job `active`/`waiting` trong `/api/v1/school/queue`; restart `worker`.
- Worker lỗi không làm ngừng web: các trang đọc vẫn chạy; điểm AI chưa có hiển thị "Đang tính".

## 8. Model embedding và hiệu chuẩn AI

- Model `Xenova/multilingual-e5-small` (384 chiều). Image worker tải sẵn lúc build vào `/models` và chạy offline (`HF_HUB_OFFLINE=1`). Chạy worker trên máy: `make model` tải vào `MODEL_CACHE_DIR` (mặc định `./.cache/models`).
- Đổi model hoặc kích thước vector: cần migration cột `vector(384)` + tạo lại toàn bộ embedding; `model_version` lưu cùng điểm để biết điểm tính bằng model nào.
- **Hiệu chuẩn ngưỡng cosine** (sau khi đã seed và worker đã chạy ít nhất một lượt, cần tối thiểu 20 cặp hồ sơ-bài toán): `make calibrate` (hoặc `docker compose exec worker pnpm match:calibrate`). Script đo cosine bằng pgvector trên tối đa 200 cặp, ghi `match.cosineLow` (phân vị 10) và `match.cosineHigh` (phân vị 95) vào `system_settings`. Điểm `LIVE` cũ cần tính lại (job `match.recompute-challenge`); điểm `SNAPSHOT` lúc ứng tuyển không đổi.
- Test AI cần model: `docker compose run --rm worker pnpm test:ai`.

## 9. Kiểm thử

- Unit: `make test`. Integration (cần Docker): `make test-integration` (bật PostgreSQL + Redis tạm ở `docker-compose.test.yml`, database `jobconnect_test`, tmpfs nên luôn sạch); dọn bằng `make test-infra-down`.
- Cảnh báo: `pnpm test:integration` ghi vào database trỏ bởi `DATABASE_URL`; luôn đặt về `jobconnect_test` (Makefile đã làm), không trỏ vào database dev.
- E2E: bật app (`make run` + seed), rồi `pnpm test:e2e`.

## 10. Sự cố thường gặp

| Triệu chứng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Web dừng ngay, log "Cấu hình môi trường không hợp lệ" | Thiếu/sai biến, secret < 32 ký tự | Sửa theo tên biến trong log; xem `.env.example` |
| Web trong Docker không kết nối được PostgreSQL | `.env` có `DATABASE_URL=...localhost` ghi đè giá trị compose | Xóa các biến `localhost` khỏi `.env`, `docker compose up -d` |
| `pnpm db:seed` báo "Từ chối chạy seed khi NODE_ENV=production" | Container chạy production | Thêm `-e NODE_ENV=development` (chỉ dev) |
| Không nhận email xác minh | Worker không chạy hoặc SMTP sai | `make ps`, `make logs S=worker`; xem hộp thư Mailpit http://localhost:8025 |
| Không đăng nhập được dù đúng mật khẩu | Email chưa xác minh (`requireEmailVerification`) hoặc tài khoản `LOCKED` | Xác minh email; SCHOOL mở khóa ở `/api/v1/school/users/[id]/unlock` |
| Tải file lỗi 403 | Token ký hết hạn hoặc `FILE_SIGN_SECRET` đổi | Lấy đường dẫn mới từ `/api/v1/files/sign` |
| Link MinIO tải về không mở được | `S3_PUBLIC_ENDPOINT` trỏ tên nội bộ `minio` | Đặt `S3_PUBLIC_ENDPOINT` thành địa chỉ trình duyệt truy cập được |
| Điểm AI mãi "Đang tính" | Worker chưa chạy hoặc model chưa có | Kiểm tra worker và `/models`; xem job `embed.*`/`match.compute` hỏng |
| Điểm AI toàn gần 0 hoặc gần 100 | Ngưỡng cosine chưa hiệu chuẩn | `make calibrate` |
| `make calibrate` báo thiếu cặp | Chưa có đủ 20 cặp hoặc vector chưa tạo | Seed, chờ worker, chạy lại |
| `/api/health` `degraded` | Redis lỗi | Kiểm tra `redis`; web vẫn đọc từ PostgreSQL |
| Cố sửa/xóa `audit_logs` bị lỗi `restrict_violation` | Trigger chặn (đúng thiết kế) | Không xử lý; bảng chỉ thêm |
| Không sửa được tiêu chí chấm | Bài toán đã duyệt, tiêu chí bị khóa | Gửi duyệt lại (chỉ khi chưa có ai ứng tuyển) |
| `make load-test` không thấy script | Chưa có `tests/load/` | Viết script k6 vào `tests/load/` |
