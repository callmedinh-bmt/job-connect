# Các quyết định tự chọn

Ghi lại những điểm prompt (`PROMPT_TRIEN_KHAI.md`) chưa nêu hoặc mơ hồ, và những chỗ code khác prompt. Quyết định kiến trúc lớn nằm ở `docs/adr/`.

## Thương hiệu và giao diện

- **Logo:** người dùng cung cấp `public/brand/ptit-logo.png` (PTIT) và `public/brand/jobconnect-logo.webp` (JobConnect). Không vẽ lại logo.
- **Màu thương hiệu:** đỏ PTIT `#C8102E` làm `brand-600`, thang `--color-brand-25..950` trong `src/styles/theme.css`. Component dùng token ngữ nghĩa (`text-primary`, `bg-secondary`...), không viết mã màu trực tiếp.
- **Theme sáng/tối:** thay `next-themes` bằng provider riêng (`src/providers/theme.tsx`, `theme-script.ts`) vì `next-themes` chèn thẻ `<script>` trong cây React và gây cảnh báo với React 19. `next-themes` vẫn còn trong `package.json` nhưng không dùng (đề xuất gỡ). Mặc định theo hệ thống (`system`), lớp CSS `light-mode` / `dark-mode`; prompt yêu cầu sáng là mặc định.
- **Tên sản phẩm:** đặt trong `NEXT_PUBLIC_APP_NAME` (mặc định `JobConnect`).
- **Thiết kế:** `docs/design/jobconnect.html`; mô tả sản phẩm ở `PRODUCT.md`.

## Client và API

- `apiFetch` (`src/lib/api-client.ts`) bóc lớp `{ data }` của Route Handler để component dùng trực tiếp; lỗi `{ error }` đổi thành `ApiError` (có `code`, `fields`, `requestId`). Mất mạng trả `ApiError` mã `NETWORK_ERROR`.
- Mã lỗi nghiệp vụ ổn định (`src/modules/common/errors.ts`): `VALIDATION` 400, `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `CONFLICT`/`INVALID_TRANSITION`/`QUOTA_EXCEEDED`/`DEADLINE_PASSED` 409, `RATE_LIMITED` 429, `INTERNAL` 500.
- `GET /api/health` và `GET /api/v1/health` (bí danh) trả `ok`/`degraded`/`error`; Redis lỗi thì `degraded` (vẫn 200), PostgreSQL lỗi thì 503.
- Idempotency: `apiFetch` gửi header `Idempotency-Key` nếu được truyền; chống trùng ở tầng dữ liệu bằng unique (một đơn mỗi sinh viên mỗi bài, `notifications_dedupe_uq`).
- `src/proxy.ts` (tên mới của middleware ở Next.js 16) chỉ chuyển hướng người chưa có cookie phiên về `/login?next=...`; quyền thật kiểm ở service.

## Dữ liệu

- UUIDv7 làm khóa chính (`src/lib/ids.ts`); điểm chấm và tổng điểm dùng `numeric`, điểm 0-10 bước 0,5 có `CHECK`.
- Thêm bảng ngoài danh sách tối thiểu của prompt: `student_cvs` (nhiều phiên bản CV), `challenge_snapshots` (so sánh bản duyệt trước), `algorithm_versions` (phiên bản trọng số AI), `violation_reports`, `export_jobs`.
- Cài đặt hệ thống trong `system_settings`, giá trị mặc định ở `src/modules/common/settings.ts` (`SETTING_DEFAULTS`): giờ làm tối đa 40, hạn công bố 14 ngày, cửa sổ phúc tra 5 ngày, lưu hồ sơ `RETENTION_DAYS` (7), hồ sơ tối thiểu 80%, bật AI, ngưỡng cosine, trọng số AI, phiên bản điều khoản `2026-01`. Cache 30 giây ở Redis.
- Seed lưu mốc thời gian đầu tiên vào `system_settings` (`seed.anchor`) để chạy lại ra cùng khóa, bản ghi đã có bị bỏ qua. Seed từ chối chạy khi `NODE_ENV=production`.
- Ràng buộc CHECK `challenges_hours_chk` cho phép 1-400 giờ; giới hạn 40 giờ áp ở tầng service theo cài đặt để nhà trường chỉnh được.
- Tổng trọng số tiêu chí đúng 100% được kiểm ở `validation.ts` khi gửi duyệt; trigger DB chỉ chặn tổng vượt 100 và chặn sửa sau khi khóa.

## Lưu file

- Compose dùng **MinIO** (S3) làm mặc định (`STORAGE_DRIVER=s3`) thay vì Docker volume như prompt; `StorageDriver` vẫn có bản `local` (volume `storage`). Image `minio/minio` đã bị gỡ khỏi Docker Hub nên dùng `chainguard/minio:latest` (tag `latest`, trái quy ước ghim phiên bản; xem RUNBOOK). Bucket tự tạo ở lần ghi file đầu tiên.
- Loại tệp kiểm bằng nội dung (`file-type`), cho phép pdf, docx, doc, zip, png, jpg, txt, md; tối đa 20 MB; đổi tên ngẫu nhiên; tải xuống qua đường dẫn có ký HMAC và hạn (`FILE_SIGN_SECRET`), kiểm quyền trước khi ký.
- Link Git/demo/video và `evidenceUrl` chỉ nhận `https` (Zod và `CHECK submissions_https_chk`); server không truy cập các link này.

## Đăng nhập

- Better Auth, `requireEmailVerification: true`, `autoSignIn: false`; phiên 7 ngày, làm mới sau 1 ngày; cookie `HttpOnly`, `SameSite=Lax`, `Secure` ở production. Redis là `secondaryStorage` (đọc nhanh, lỗi thì quay về PostgreSQL).
- Tài khoản `SCHOOL` chỉ tạo bằng CLI `create-school-admin` hoặc do `SCHOOL` tạo cán bộ (`POST /api/v1/school/staff`, trả mật khẩu tạm một lần).
- Rate limit: Better Auth 30 lần/60 giây (lưu Redis); API v1 dùng `limit` từng route (ví dụ đăng ký 5 lần/phút theo IP). `RATE_LIMIT_DISABLED=true` chỉ dành cho môi trường test.

## AI so khớp

- Công thức (`src/modules/matching/score.ts`): 45% kỹ năng bắt buộc, 25% nội dung (cosine đã quy đổi), 15% kỹ năng ưu tiên, 15% điều kiện; thành phần không khai báo thì bỏ và chia lại trọng số bằng phương pháp phần dư lớn nhất để tổng đúng 100. Ví dụ 80/70/50/100 → 76 có trong test.
- Hệ số bằng chứng kỹ năng: có dự án/chứng chỉ/link chứng minh nhân 1,0; tự khai nhân 0,8 (tính bằng số nguyên để tránh sai số float).
- Điểm tiềm năng = 60% phù hợp + 25% kết quả bài trước + 15% bằng chứng năng lực; thiếu thành phần thì bỏ và chia lại, không trừ điểm.
- Văn bản dùng tiền tố `query: `, cắt đoạn tối đa 480 token, mean pooling, chuẩn hóa L2; vector 384 chiều, HNSW `vector_cosine_ops`. Tạo vector trong job BullMQ (so `contentHash`), không trong request.
- **Cách đo ngưỡng cosine:** cosine của họ E5 dồn ở ~0,75-0,94 nên không nhân 100 trực tiếp. `scripts/calibrate-matching.ts` (`make calibrate`) lấy tối đa 200 cặp (sinh viên, bài toán) từ DB (ưu tiên cặp đã có đơn, bổ sung cặp chéo), yêu cầu tối thiểu 20 cặp, tính cosine bằng pgvector, rồi lưu `match.cosineLow` = phân vị 10 và `match.cosineHigh` = phân vị 95 (nội suy tuyến tính, làm tròn 4 chữ số) vào `system_settings`. Quy đổi: `≤ low → 0`, `≥ high → 100`, giữa hai ngưỡng tuyến tính.
- **Trạng thái hiệu chuẩn:** chưa chạy trên dữ liệu seed. Đang dùng mặc định `0,78` và `0,92` (`SETTING_DEFAULTS`; `tests/ai` cũng dùng đúng hai số này). Cần chạy `make calibrate` sau khi worker đã tạo vector cho dữ liệu seed.
- `ExplanationProvider` chỉ có `template` (không LLM); `EXPLANATION_PROVIDER` chỉ nhận `template`.
- Điểm chốt lúc ứng tuyển lưu ở `match_scores` với `kind=SNAPSHOT` kèm `algorithm_version`, `model_version`, `input_hash`; điểm hiện tại là `kind=LIVE`. Sinh viên tắt `aiScoreVisible` thì ứng viên vẫn trong danh sách.
- Không dùng làm đầu vào: họ tên, ảnh, giới tính, ngày sinh, quê quán, dân tộc, tôn giáo, sức khỏe, GPA (GPA chỉ là bộ lọc doanh nghiệp tự bật).

## Worker và hàng đợi

- Một hàng đợi `jobconnect`, 8 loại job; thử lại 5 lần, backoff mũ 5 giây; job hỏng được giữ (`removeOnFail: false`), job xong giữ 1 giờ/1000. `scheduler.tick` lặp mỗi 60 giây (idempotent) đảm nhiệm chuyển trạng thái theo mốc giờ, `FORFEITED`, nhắc hạn, cảnh báo trễ kết quả, xóa dữ liệu hết hạn lưu. Mỗi loại job có semaphore riêng.
- Healthcheck worker bằng tệp heartbeat `/tmp/worker-alive`.
- Redis mất kết nối: cache và rate limit bỏ qua lỗi, trang đọc vẫn chạy từ PostgreSQL.

## Chạy và build

- Dockerfile dùng `node:24-slim` thay vì distroless: web cần shell để chạy `entrypoint-web.sh` (migrate rồi `node server.js`), worker cần shell và native addon (onnxruntime, sharp). Image web có bộ migrator riêng (`/opt/migrator`).
- Model embedding tải lúc build image worker (`scripts/download-model.ts`) vào `/models`, chạy runtime với `HF_HUB_OFFLINE=1`.
- `pnpm@11`; `next@16.5.3`. Công cụ chạy là `pnpm` (prompt viết `npm run db:seed`).
- `Makefile` chạy được trên cmd/PowerShell/Git Bash (dùng `node -e` thay lệnh shell riêng).

## Khác biệt đã biết giữa prompt và code

- Prompt: compose gồm `web`, `worker`, `postgres`, `redis`, `mailpit`. Code thêm `minio`.
- Prompt: lưu file mặc định vào Docker volume. Code: mặc định S3 (MinIO).
- Prompt: chế độ sáng là mặc định. Code: provider mặc định `system`.
- Prompt: Lighthouse, k6, ảnh chụp 375/1280 px, E2E đủ 3 kịch bản: chưa hoàn tất (xem `handoff.md`).
- Prompt: `docs/design`. Có `docs/design/jobconnect.html`.
