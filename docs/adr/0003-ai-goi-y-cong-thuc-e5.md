# ADR 0003: AI chỉ gợi ý, tính điểm bằng công thức, model E5 small

- Trạng thái: chấp nhận
- Ngày: 2026-12-20

## Bối cảnh

Doanh nghiệp cần lọc nhanh nhiều ứng viên, sinh viên cần biết mình phù hợp bài toán nào. Nhưng điểm do mô hình sinh tự do khó giải thích, dễ thiên vị, và không được quyết định tuyển hay loại. Cần chạy không cần API key, dữ liệu cá nhân không ra khỏi hệ thống.

## Quyết định

- Điểm phù hợp tính bằng công thức xác định (`src/modules/matching/score.ts`): 45% kỹ năng bắt buộc, 25% nội dung hồ sơ (cosine), 15% kỹ năng ưu tiên, 15% điều kiện; thành phần không khai báo thì bỏ và chia lại trọng số. Điểm tiềm năng (chỉ doanh nghiệp thấy) = 60% phù hợp + 25% kết quả bài trước + 15% bằng chứng năng lực. Không LLM nào tự chấm hay đổi điểm.
- Phần "nội dung" dùng `Xenova/multilingual-e5-small` (384 chiều, đa ngữ, chạy bằng `@huggingface/transformers` trong worker, không cần API key). Văn bản thêm tiền tố `query: `, cắt đoạn ≤ 480 token, mean pooling, chuẩn hóa L2.
- Cosine của họ E5 dồn ở khoảng cao nên quy đổi 0-100 bằng hai ngưỡng (phân vị 10 và 95 của dữ liệu mẫu) lưu ở `system_settings`, đo bằng `scripts/calibrate-matching.ts`.
- Giải thích sinh bằng mẫu câu từ dữ liệu thật; interface `ExplanationProvider` cho phép gắn LLM sau này, tắt mặc định, không được đổi điểm hay nhận dữ liệu định danh.
- AI chỉ gợi ý: không tự chuyển trạng thái, không tự loại. Điểm AI không cộng vào điểm chấm; xếp hạng cuối chỉ dùng điểm người chấm. Mọi chỗ hiển thị có nhãn "AI gợi ý", "Cách tính", "Báo điểm chưa đúng".
- Không dùng họ tên, ảnh, giới tính, ngày sinh, quê quán, dân tộc, tôn giáo, sức khỏe, GPA làm đầu vào.
- Điểm chốt lúc ứng tuyển lưu kèm `algorithm_version`, `model_version`, `input_hash`; sinh viên có quyền ẩn điểm AI với doanh nghiệp; nhà trường giám sát và tạo phiên bản trọng số mới, có công tắc tắt toàn bộ.
- Tạo vector và điểm trong job nền, không trong request.

## Hệ quả

- Kết quả giải thích được và tái lập được; test được bằng ví dụ (80, 70, 50, 100 → 76).
- Chất lượng phần nội dung phụ thuộc model nhỏ và ngưỡng hiệu chuẩn; ngưỡng mặc định (0,78 / 0,92) chưa đo trên dữ liệu seed.
- Image worker lớn hơn (mang model); chạy offline.
- Worker hoặc model lỗi thì các chức năng khác vẫn chạy, điểm hiện "Đang tính".
