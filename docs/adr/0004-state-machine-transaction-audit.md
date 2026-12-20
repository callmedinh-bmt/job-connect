# ADR 0004: State machine, transaction, SELECT FOR UPDATE, audit append-only

- Trạng thái: chấp nhận
- Ngày: 2026-12-20

## Bối cảnh

Bài toán và đơn ứng tuyển có luồng trạng thái dài, nhiều bên cùng thao tác. Có các điều kiện đua: nhiều yêu cầu chọn người cùng lúc không được vượt số suất làm bài, nộp sát hạn, chấm đồng thời. Cần truy vết ai làm gì và không cho sửa lịch sử.

## Quyết định

- Luồng trạng thái viết thành state machine thuần ở `src/modules/common/state-machine.ts` (`assertChallengeTransition`, `assertApplicationTransition`, hủy bắt buộc có lý do). Service luôn gọi trước khi đổi trạng thái.
- Mọi chuyển trạng thái chạy trong một transaction ngắn (`withTx`, `src/modules/common/tx.ts`, `read committed`), khóa bản ghi bằng `SELECT ... FOR UPDATE` (`lockById`; khi chọn vào vòng làm bài thì khóa các đơn của bài toán trong `lockChallengeApplications`, `application/service.ts`, rồi đếm số suất đang giữ), ghi `audit_logs` và tạo thông báo cùng transaction.
- Việc ngoài transaction (gửi email, xóa cache, đưa job) đặt vào danh sách `afterCommit`, chạy sau commit; lỗi ở đó chỉ ghi log.
- Chống trùng bằng ràng buộc dữ liệu: unique `(challenge_id, student_id)` cho đơn, unique phiên bản bài nộp, `notifications_dedupe_uq`. Hạn nộp tính theo giờ server.
- `audit_logs` chỉ thêm: trigger chặn UPDATE, DELETE, TRUNCATE. Lưu `before`/`after` (jsonb) và `request_id`.
- Tiêu chí chấm khóa từ lúc duyệt bằng trigger DB (`criteria_locked_at`); trigger khác chặn tổng trọng số vượt 100.
- Job nền idempotent, thử lại 5 lần có giãn cách.

## Hệ quả

- Không có khoảng trống để hai yêu cầu cùng giành suất cuối; có integration test song song (`challenge-lifecycle-concurrency`, `grading-concurrency`).
- Khóa dòng làm các thao tác cùng bài toán xếp hàng; transaction giữ ngắn để giảm chờ.
- Lịch sử không sửa được kể cả bởi quản trị ứng dụng; sửa sai phải thêm bản ghi mới.
- Chuyển trạng thái mới phải đi qua state machine và `withTx`, nếu không sẽ lệch quy ước.
