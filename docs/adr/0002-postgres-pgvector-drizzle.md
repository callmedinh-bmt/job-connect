# ADR 0002: PostgreSQL + pgvector + Drizzle, UUIDv7 và numeric

- Trạng thái: chấp nhận
- Ngày: 2026-12-20

## Bối cảnh

Dữ liệu có quan hệ chặt, cần giao dịch và ràng buộc (mỗi sinh viên một đơn mỗi bài, tổng trọng số, khóa tiêu chí), tìm kiếm tiếng Việt có dấu và không dấu, và tìm gần nhất theo vector cho AI so khớp. Điểm chấm phải chính xác (không sai số số thực).

## Quyết định

- Một cơ sở dữ liệu PostgreSQL 17, image `pgvector/pgvector:pg17`. Migration đầu bật `vector`, `unaccent`, `pg_trgm`.
- Vector 384 chiều lưu ở `profile_embeddings` và `challenge_embeddings`, index HNSW `vector_cosine_ops`; không dùng dịch vụ vector riêng.
- Drizzle ORM cho truy vấn có kiểu; migration viết thành SQL lưu trong `drizzle/`, áp bằng `scripts/migrate.ts`. Ràng buộc, trigger và index đặc biệt (trigram, trigger) nằm trong SQL thủ công `0002`.
- Khóa chính UUIDv7 (`uuid` v7, `src/lib/ids.ts`): sắp xếp theo thời gian, thân thiện với index B-tree.
- Điểm và tổng điểm dùng `numeric` (`scores.score numeric(3,1)`, `results.total numeric(5,2)`), không dùng `float`. Thời gian `timestamptz`, hiển thị theo `Asia/Ho_Chi_Minh`.
- Tìm kiếm: hàm `f_unaccent` (IMMUTABLE, xử lý cả "đ") + GIN `gin_trgm_ops`.
- Danh sách phân trang theo con trỏ (cursor).

## Hệ quả

- Một nơi sao lưu và khôi phục; dữ liệu và vector luôn nhất quán.
- Phải dùng image PostgreSQL có pgvector; môi trường không có pgvector không chạy được.
- Đổi model embedding (kích thước vector) cần migration và tạo lại embedding.
- Drizzle không sinh migration lùi; rollback dựa vào sao lưu (xem `docs/RUNBOOK.md`).
- Ở quy mô rất lớn, HNSW trong PostgreSQL có thể cần tinh chỉnh; chưa đo (chưa có test tải).
