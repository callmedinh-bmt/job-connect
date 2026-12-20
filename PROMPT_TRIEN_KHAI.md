# PROMPT TRIỂN KHAI: PTIT STUDENT JOBCONNECT

Nền tảng tuyển dụng sinh viên qua bài toán thực tế của doanh nghiệp.

Bạn là kỹ sư full-stack cấp cao. Hãy xây dựng **toàn bộ** hệ thống dưới đây trong **một lần thực hiện**.

## 0. Cách làm việc

- Không chia giai đoạn, không làm bản rút gọn, không dừng lại hỏi "có làm tiếp không".
- Không để `TODO`, nút không hoạt động, trang "sắp ra mắt" hoặc dữ liệu viết cứng trong component. Mọi số liệu trên giao diện phải lấy từ PostgreSQL.
- Thiếu thông tin thì chọn phương án hợp lý nhất và ghi vào `docs/DECISIONS.md`.
- Trước khi dùng một thư viện, đọc tài liệu của đúng phiên bản đã cài. Không đoán API.
- Commit theo từng phần việc, thông điệp theo Conventional Commits.
- Chỉ báo hoàn thành khi mọi mục ở phần 13 đã chạy và đạt. Mục nào không đạt thì nói rõ.

## 1. Sản phẩm

Tên sản phẩm: **PTIT Student JobConnect**, tên ngắn trên logo chữ và thanh menu: **JobConnect** (đặt trong một biến cấu hình để đổi được).

Doanh nghiệp gửi tin tuyển dụng kèm một bài toán. Nhà trường duyệt. Sinh viên ứng tuyển, người qua vòng hồ sơ sẽ làm bài và nộp. Doanh nghiệp chấm theo tiêu chí đã công bố, xếp hạng rồi chọn người.

Có đúng 3 vai trò: `STUDENT`, `COMPANY`, `SCHOOL`. Quản trị hệ thống thuộc vai trò `SCHOOL`. Sinh viên tham gia cá nhân, không có nhóm.

Ngoài phạm vi: thanh toán, chat trực tiếp, AI tự chấm bài hoặc tự loại ứng viên, ứng dụng mobile, đăng nhập mạng xã hội.

## 2. Công nghệ bắt buộc

| Phần | Lựa chọn |
|---|---|
| Framework | Next.js 16 bản vá mới nhất, App Router, TypeScript `strict`. Dùng cho cả frontend và backend |
| Giao diện | Untitled UI React (bản mã nguồn mở), Tailwind CSS v4, React Aria, `@untitledui/icons` |
| 3D | `three` và `@react-three/fiber` |
| Cơ sở dữ liệu | PostgreSQL, Drizzle ORM, migration bằng SQL có lưu trong repo |
| Redis | Cache, giới hạn tần suất, phiên đăng nhập, hàng đợi BullMQ |
| Đăng nhập | Better Auth, email + mật khẩu, phiên lưu PostgreSQL và Redis |
| Kiểm tra dữ liệu | Zod, dùng chung schema cho client và server |
| Biểu đồ | Recharts |
| AI so khớp | pgvector trong PostgreSQL, `@huggingface/transformers` chạy model `Xenova/multilingual-e5-small` (384 chiều) trong `worker`. Không cần API key |
| Email | Nodemailer; môi trường dev dùng Mailpit |
| Kiểm thử | Vitest, Playwright |
| Chạy | Docker Compose: `web`, `worker`, `postgres`, `redis`, `mailpit` |

Khởi tạo giao diện bằng `npx untitledui@latest init --nextjs`, thêm component bằng `npx untitledui@latest add <tên>`. Chỉ dùng component miễn phí. Component nào chỉ có ở bản PRO thì tự dựng từ component gốc, theo cùng quy tắc thiết kế.

## 3. Kiến trúc

```
src/
  app/
    (public)/        trang chủ, danh sách bài toán, hồ sơ doanh nghiệp
    (auth)/          đăng nhập, đăng ký, xác minh email, quên mật khẩu
    student/  company/  school/
    api/v1/          Route Handlers
  modules/           identity, company, student, challenge, application,
                     submission, grading, matching, interview, notification, audit, report
    <module>/        schema.ts  service.ts  repository.ts  policy.ts  dto.ts
  components/        ui/ (Untitled UI)  shared/  three/
  lib/               db, redis, queue, storage, mailer, logger, env
  worker/            tiến trình BullMQ chạy riêng
```

- Route Handler và Server Action chỉ làm 3 việc: kiểm tra đầu vào, gọi service, trả kết quả. Nghiệp vụ nằm trong `service.ts`.
- Phân quyền kiểm tra trong `policy.ts` ở tầng service, cho từng bản ghi. Kiểm tra ở `proxy.ts` hoặc layout chỉ để chuyển hướng, không được coi là lớp bảo vệ.
- Server Component đọc dữ liệu bằng cách gọi service trực tiếp, không gọi ngược HTTP vào chính ứng dụng.
- Biến môi trường được kiểm tra bằng Zod khi khởi động; thiếu biến thì dừng và báo rõ tên biến.
- Lỗi API theo một dạng: `{ error: { code, message, fields?, requestId } }`.
- File tải lên đi qua interface `StorageDriver`: bản mặc định lưu vào Docker volume, có thêm bản S3.

## 4. Luồng trạng thái

Viết thành state machine ở tầng service. Mọi chuyển trạng thái phải chạy trong transaction, khóa bản ghi (`SELECT ... FOR UPDATE`), ghi `audit_logs` và tạo thông báo.

**Bài toán (`challenges.status`)**

```
DRAFT → PENDING_REVIEW → APPROVED → OPEN → SCREENING → IN_PROGRESS → GRADING → CLOSED
             ├→ CHANGES_REQUESTED → PENDING_REVIEW
             └→ REJECTED
Từ DRAFT đến IN_PROGRESS có thể → CANCELLED (bắt buộc có lý do)
```

**Đơn ứng tuyển (`applications.status`)**

```
APPLIED → SHORTLISTED → SUBMITTED → GRADED → INTERVIEW → SELECTED
   ├→ REJECTED   ├→ FORFEITED (quá hạn nộp)   └──────────→ NOT_SELECTED
   └→ WITHDRAWN (sinh viên rút, được phép trước khi nộp bài)
```

`GRADED` có thể chuyển thẳng sang `SELECTED` hoặc `NOT_SELECTED` nếu doanh nghiệp không cần phỏng vấn.

## 5. Quy tắc nghiệp vụ

1. Doanh nghiệp phải được nhà trường xác minh mới gửi được bài toán.
2. Bài toán phải có: mô tả vấn đề, sản phẩm cần nộp, 3 đến 8 tiêu chí chấm có tổng trọng số đúng 100%, số người được làm bài, số vị trí tuyển, các mốc thời gian, số giờ làm ước tính, điều khoản sở hữu bài làm.
3. Số giờ làm ước tính tối đa 40. Vượt quá thì không gửi duyệt được. Giới hạn này nhà trường chỉnh được trong cài đặt.
4. Tiêu chí và trọng số bị khóa từ lúc duyệt. Muốn sửa phải gửi duyệt lại, và chỉ khi chưa có ai ứng tuyển.
5. Mỗi sinh viên chỉ có một đơn cho mỗi bài toán (ràng buộc unique trong DB).
6. Sinh viên phải được nhà trường xác minh và hoàn thành hồ sơ từ 80% mới ứng tuyển được.
7. Doanh nghiệp không được chọn vào vòng làm bài nhiều hơn số người đã khai. Phải chịu được hai yêu cầu chạy cùng lúc.
8. Trước hạn, sinh viên nộp lại nhiều lần được. Giữ mọi phiên bản; bản cuối cùng là bản được chấm. Hạn nộp tính theo giờ server.
9. Mỗi tiêu chí chấm 0 đến 10, bước 0,5, và có nhận xét. Nhiều người chấm thì lấy trung bình theo từng tiêu chí.
10. `Tổng = Σ(trọng_số_i × điểm_i) / 100`, làm tròn 2 chữ số, dùng `numeric`, không dùng `float`.
11. Bằng điểm thì so lần lượt điểm của tiêu chí có trọng số cao hơn, sau đó so thời điểm nộp sớm hơn.
12. Doanh nghiệp phải công bố kết quả và nhận xét cho tất cả người đã nộp trong 14 ngày sau hạn nộp. Quá hạn thì báo cho nhà trường và khóa quyền đăng bài toán mới đến khi hoàn tất.
13. Sau khi công bố, sinh viên xem được điểm từng tiêu chí, nhận xét, thứ hạng của mình và phân bố điểm ẩn danh. Không xem được tên hay bài của người khác.
14. Sinh viên được gửi một yêu cầu phúc tra trong 5 ngày. Nhà trường xem xét và yêu cầu doanh nghiệp trả lời.
15. Bài làm thuộc về sinh viên theo mặc định. Điều khoản khác phải hiện rõ trước khi ứng tuyển và sinh viên phải bấm đồng ý; lưu phiên bản điều khoản và thời điểm đồng ý.
16. Dữ liệu cá nhân: khi ứng tuyển phải có đồng ý xử lý dữ liệu, và một ô riêng, mặc định không chọn, cho phép doanh nghiệp giữ hồ sơ. Người không được tuyển và không chọn ô đó thì worker xóa bản sao hồ sơ, CV phía doanh nghiệp và thu hồi quyền xem sau `RETENTION_DAYS` (mặc định 7, tính từ khi hết hạn phúc tra). Hồ sơ gốc của sinh viên không bị ảnh hưởng.

## 5A. AI so khớp và gợi ý ứng viên

Có hai điểm, thang 0 đến 100, hiển thị số nguyên. Tính trong module `matching`, không để LLM tự nghĩ ra điểm.

### Điểm phù hợp (sinh viên và doanh nghiệp cùng thấy một con số)

| Thành phần | Trọng số | Cách tính |
|---|---|---|
| Kỹ năng bắt buộc | 45% | Trung bình của `min(mức hiện có / mức yêu cầu, 1)`. Kỹ năng có dự án hoặc chứng chỉ chứng minh nhân 1,0; chỉ tự khai nhân 0,8 |
| Nội dung hồ sơ | 25% | Độ tương đồng ngữ nghĩa giữa (dự án, kinh nghiệm, mục tiêu) và (bài toán, yêu cầu) |
| Kỹ năng ưu tiên | 15% | Cách tính giống kỹ năng bắt buộc |
| Điều kiện | 15% | Ngành, năm học, thời gian rảnh, địa điểm hoặc làm từ xa |

Ví dụ để viết test: 80, 70, 50, 100 theo thứ tự bảng → `0,45×80 + 0,25×70 + 0,15×50 + 0,15×100 = 76`.

- Bài toán không khai báo một thành phần thì bỏ thành phần đó và chia lại trọng số. Sinh viên thiếu dữ liệu thì tính 0 cho phần thiếu và chỉ rõ cần bổ sung gì.
- Thêm tiền tố `query: ` cho cả hai văn bản, dùng mean pooling và chuẩn hóa vector. Văn bản dài phải cắt đoạn theo giới hạn token của model rồi gộp lại.
- Cosine của họ model E5 thường dồn ở khoảng cao, **không được nhân 100 rồi hiển thị thẳng**. Quy đổi về 0-100 bằng hai ngưỡng thấp và cao, đo từ dữ liệu mẫu, lưu trong `system_settings`; ghi cách đo vào `DECISIONS.md`.
- Nhãn: từ 80 "Rất phù hợp", 60-79 "Phù hợp", 40-59 "Cần bổ sung", dưới 40 "Ít phù hợp".

### Điểm tiềm năng (chỉ doanh nghiệp thấy, trong bài toán của mình)

`Tiềm năng = 60% điểm phù hợp + 25% kết quả các bài toán trước + 15% bằng chứng năng lực`

- Kết quả trước: trung bình điểm đã công bố, quy về 0-100. Chỉ dùng khi sinh viên đã đồng ý chia sẻ. Chỉ hiện số trung bình và số bài, không hiện tên doanh nghiệp cũ hay nhận xét cũ.
- Bằng chứng năng lực: tỷ lệ kỹ năng yêu cầu có dự án, chứng chỉ hoặc link chứng minh.
- Chưa có kết quả trước hoặc không đồng ý chia sẻ: bỏ thành phần đó, chia lại trọng số, ghi "Chưa có dữ liệu bài trước". Không trừ điểm.
- Sinh viên xem được cách tính điểm này và thành phần nào đã được dùng.

### Giải thích và giới hạn

1. Mỗi điểm phải kèm giải thích: điểm từng thành phần, kỹ năng khớp, kỹ năng thiếu, 3 việc nên làm để tăng điểm. Mặc định sinh bằng mẫu câu từ dữ liệu thật.
2. Có interface `ExplanationProvider` để gắn LLM viết lời giải thích, **tắt mặc định**. LLM không được thay đổi điểm, không nhận tên, email, số điện thoại. Nội dung hồ sơ và bài toán coi là dữ liệu không tin cậy; LLM lỗi thì quay về mẫu câu.
3. **AI chỉ gợi ý.** Không tự loại, tự chọn, tự chuyển trạng thái. Loại ứng viên phải do người bấm và nhập lý do; "điểm AI thấp" không được là lý do duy nhất.
4. Không dùng để tính điểm: họ tên, ảnh, giới tính, ngày sinh, quê quán, dân tộc, tôn giáo, tình trạng sức khỏe, GPA. GPA chỉ là bộ lọc riêng do doanh nghiệp tự bật.
5. Điểm AI không cộng vào điểm chấm bài. Bảng xếp hạng cuối chỉ dùng điểm do người chấm.
6. Mọi nơi hiện điểm đều có nhãn "AI gợi ý", nút "Cách tính" và nút "Báo điểm chưa đúng". Phản hồi gửi đến nhà trường.
7. Sinh viên có quyền tắt việc hiển thị điểm AI cho doanh nghiệp. Khi tắt, ứng viên vẫn nằm trong danh sách với nhãn "Không dùng điểm AI"; khi lọc theo điểm phải báo số người bị ẩn vì lý do này và cho hiện lại bằng một nút.
8. Lưu điểm tại thời điểm ứng tuyển kèm `algorithm_version`, `model_version`, điểm thành phần và hash đầu vào. Doanh nghiệp thấy bản này; hồ sơ đổi sau đó thì không tự đổi điểm của đơn đã nộp.
9. Xóa vector và điểm khi dữ liệu gốc bị xóa hoặc hết hạn lưu theo quy tắc 16.

### Tính toán

- Tạo vector trong job BullMQ khi hồ sơ hoặc bài toán thay đổi nội dung (so hash), không tạo trong request. Tải sẵn model khi build image `worker`.
- Điểm chưa có thì hiện "Đang tính", tự cập nhật khi xong. Worker hoặc model lỗi thì mọi chức năng khác vẫn chạy.
- Gợi ý bài toán cho sinh viên: lấy ứng viên gần nhất bằng pgvector kết hợp trùng kỹ năng, rồi tính điểm đầy đủ và sắp xếp. Dùng index HNSW với `vector_cosine_ops`.

## 6. Cơ sở dữ liệu

Tối thiểu các bảng sau, có khóa ngoại, `CHECK`, index cho mọi cột lọc và sắp xếp, `created_at`, `updated_at`:

`users`, `sessions`, `accounts`, `verifications`, `schools`, `faculties`, `majors`, `student_profiles`, `student_skills`, `student_projects`, `skills`, `companies`, `company_members`, `company_verifications`, `challenges`, `challenge_skills`, `challenge_criteria`, `challenge_attachments`, `challenge_reviews`, `challenge_questions`, `applications`, `application_status_history`, `consents`, `submissions`, `submission_files`, `grading_assignments`, `scores`, `results`, `appeals`, `interviews`, `bookmarks`, `notifications`, `notification_preferences`, `audit_logs`, `system_settings`, `profile_embeddings`, `challenge_embeddings`, `match_scores`, `match_feedback`.

PostgreSQL dùng image có sẵn pgvector; migration đầu tiên bật `vector`, `unaccent`, `pg_trgm`.

- Khóa chính dùng UUIDv7. Thời gian dùng `timestamptz`, hiển thị theo `Asia/Ho_Chi_Minh`.
- Tìm kiếm tiếng Việt có dấu và không dấu bằng `unaccent` và `pg_trgm`.
- Danh sách dùng phân trang theo con trỏ (cursor).
- `audit_logs` chỉ cho thêm, chặn sửa và xóa bằng trigger.

## 7. Redis và tác vụ nền

- Cache danh sách bài toán công khai và số liệu tổng hợp, có TTL và xóa cache khi dữ liệu đổi.
- Giới hạn tần suất: đăng nhập, đăng ký, quên mật khẩu, tải file, ứng tuyển.
- Job BullMQ: gửi email, mở và đóng bài toán theo mốc giờ, nhắc hạn trước 72 giờ và 24 giờ, đánh dấu `FORFEITED`, cảnh báo trễ kết quả, xóa dữ liệu hết hạn lưu, xuất Excel, tạo vector và tính điểm phù hợp.
- Job phải chạy lại an toàn (idempotent), thử lại có giãn cách, và giữ danh sách job hỏng.
- Redis mất kết nối thì trang đọc vẫn chạy từ PostgreSQL.

## 8. Thiết kế giao diện

**Phong cách:** theo Untitled UI. Nền trắng, viền mảnh, chữ rõ, khoảng cách đều. Dùng token ngữ nghĩa (`text-primary`, `bg-secondary`, `border-secondary`), không viết mã màu trực tiếp trong component.

**Màu:** đỏ và trắng theo logo PTIT.
- Logo đặt tại `public/brand/ptit-logo.svg` hoặc `.png`, do tôi cung cấp. Lấy mã đỏ từ chính file này, rồi tạo thang `--color-brand-25` đến `--color-brand-950` trong `theme.css`.
- Nếu chưa có file: tạm dùng `#C8102E` làm `brand-600`, hiện tên sản phẩm bằng chữ và ghi vào `DECISIONS.md`. **Không tự vẽ lại logo.**
- Đỏ thương hiệu dùng cho nút chính, liên kết, mục đang chọn và điểm nhấn. Không tô đỏ mảng lớn trong dashboard.
- Trạng thái lỗi và nút xóa phải phân biệt được với nút chính: dùng biểu tượng, chữ rõ nghĩa và kiểu viền, không chỉ dựa vào màu.

**Chữ:** Inter có bộ ký tự tiếng Việt, tải qua `next/font`. Toàn bộ giao diện bằng tiếng Việt, câu ngắn, đúng dấu.

**Chế độ sáng là mặc định.** Có chế độ tối.

### 8.1. Giao diện phải đầy đủ thông tin

Không làm trang chỉ có tiêu đề, vài thẻ số và khoảng trống. Áp dụng cho mọi màn hình:

- **Dashboard:** số liệu có so sánh với kỳ trước, biểu đồ, danh sách việc cần xử lý kèm hạn, hoạt động gần đây, lịch sắp tới.
- **Danh sách:** bảng hoặc thẻ nhiều trường, tìm kiếm, lọc nhiều điều kiện, sắp xếp, chọn cột, chọn nhiều dòng, xuất Excel, lưu bộ lọc trên URL.
- **Chi tiết:** phần đầu tóm tắt, các tab, cột bên cạnh chứa thông tin chính, dòng thời gian trạng thái, lịch sử thay đổi.
- **Biểu mẫu:** nhóm theo mục, có gợi ý, ví dụ, đếm ký tự, báo lỗi ngay tại ô, tự lưu nháp.
- Mọi màn hình có đủ trạng thái: đang tải (skeleton), rỗng (có hướng dẫn việc tiếp theo), lỗi (có nút thử lại), không có quyền.
- Thông tin dày nhưng phải có thứ bậc: điều quan trọng nhất ở trên cùng bên trái, phần phụ nằm trong tab hoặc khung mở rộng.

### 8.2. Trang chủ và Three.js

- Nền khói đỏ và trắng bằng shader: một mặt phẳng toàn màn hình, fragment shader dùng fbm noise có domain warping, khói trôi chậm và lệch nhẹ theo con trỏ.
- Phần giữa trang có thêm một cảnh 3D: các điểm nối thành mạng thể hiện 3 bên doanh nghiệp, nhà trường, sinh viên; chuyển động theo cuộn trang.
- Chữ trên nền khói phải đạt tương phản WCAG AA ở mọi khung hình; thêm lớp phủ nếu cần.
- Tải bằng `next/dynamic` với `ssr: false` bên trong Client Component. Chữ hero phải hiện ngay, không chờ 3D.
- Giới hạn `devicePixelRatio` tối đa 1.5, dừng vẽ khi ra khỏi màn hình hoặc ẩn tab, giải phóng geometry, material và texture khi rời trang.
- Nếu người dùng bật `prefers-reduced-motion`, máy yếu hoặc không có WebGL: thay bằng nền gradient tĩnh.
- Chỉ dùng Three.js ở trang chủ và trang đăng nhập. Dashboard không dùng.

Nội dung trang chủ: hero có ô tìm bài toán; số liệu thật từ DB; quy trình 7 bước; lợi ích riêng cho từng vai trò (chuyển tab); bài toán đang mở; doanh nghiệp đã xác minh; ví dụ một bảng tiêu chí chấm; cam kết quyền sở hữu bài làm và dữ liệu cá nhân; câu hỏi thường gặp; chân trang đầy đủ. Không bịa lời nhận xét, logo đối tác hay số liệu. Chân trang ghi: "Đồ án môn Quản lý dự án phần mềm, không phải trang chính thức của Học viện".

## 9. Màn hình theo vai trò

### 9.1. Công khai
- **Danh sách bài toán:** lọc theo lĩnh vực, kỹ năng, hình thức làm việc, địa điểm, mức lương hoặc trợ cấp, hạn nộp, số giờ làm. Thẻ hiện: tên, doanh nghiệp, kỹ năng, số vị trí, số suất làm bài, số đơn, thời gian còn lại, quyền lợi. Sinh viên đã đăng nhập thấy thêm **% phù hợp**, lọc và sắp xếp được theo %.
- **Chi tiết bài toán:** bối cảnh, vấn đề, yêu cầu, sản phẩm nộp, dữ liệu đính kèm, bảng tiêu chí và trọng số, mốc thời gian, quyền lợi, điều khoản sở hữu, hỏi đáp công khai, bài toán tương tự. Sinh viên đã đăng nhập có khung **Mức phù hợp**: vòng tròn %, thanh điểm 4 thành phần, kỹ năng khớp (có dấu tích), kỹ năng thiếu, 3 việc nên làm, nút cập nhật hồ sơ.
- **Hồ sơ doanh nghiệp:** giới thiệu, lĩnh vực, quy mô, địa chỉ, website, trạng thái xác minh, bài toán đã đăng, tỷ lệ trả kết quả đúng hạn, số sinh viên đã tuyển.

### 9.2. Sinh viên
- **Tổng quan:** tiến độ hồ sơ, đơn theo trạng thái, hạn nộp gần nhất, bài toán phù hợp nhất kèm % và lý do, kỹ năng thiếu hay gặp nhất trong các bài toán quan tâm, điểm trung bình theo nhóm tiêu chí, lịch phỏng vấn.
- **Hồ sơ:** thông tin học tập, MSSV, khoa, ngành, GPA tùy chọn, kỹ năng có mức độ, dự án, chứng chỉ, liên kết GitHub, nhiều phiên bản CV, xem trước hồ sơ như doanh nghiệp thấy.
- **Đơn của tôi:** bảng và kanban, dòng thời gian từng đơn, rút đơn.
- **Không gian làm bài:** đề bài, tài liệu, đếm ngược, danh sách sản phẩm cần nộp, nộp link Git, link demo, video, file báo cáo, ghi chú; lịch sử phiên bản.
- **Kết quả:** điểm từng tiêu chí, biểu đồ so với trung bình, nhận xét, thứ hạng, gửi phúc tra.
- **Khác:** bài đã lưu, lịch phỏng vấn (xác nhận, xin đổi giờ), thông báo, cài đặt, quản lý đồng ý dữ liệu, bật tắt chia sẻ kết quả bài trước và điểm AI, tải và xóa dữ liệu cá nhân.

### 9.3. Doanh nghiệp
- **Tổng quan:** phễu ứng tuyển, đơn theo ngày, bài chờ chấm, hạn công bố kết quả, so sánh hiệu quả giữa các bài toán.
- **Hồ sơ và xác minh:** mã số thuế, giấy phép, người đại diện, trạng thái duyệt. Thành viên có quyền `OWNER`, `RECRUITER`, `REVIEWER`.
- **Tạo bài toán:** biểu mẫu nhiều bước: thông tin tuyển dụng, bài toán, sản phẩm nộp, tiêu chí (kiểm tra tổng 100% ngay lúc nhập), mốc thời gian, quyền lợi và điều khoản, xem trước. Có mẫu tiêu chí dựng sẵn và nhân bản từ bài cũ.
- **Quản lý ứng viên:** bảng nhiều cột, lọc theo kỹ năng, ngành, GPA; xem CV tại chỗ; so sánh tối đa 4 người; chọn hoặc loại hàng loạt kèm lý do; hiện số suất còn lại.
- **Gợi ý ứng viên bằng AI (nằm trong Quản lý ứng viên):** cột % phù hợp, điểm tiềm năng và điểm bài làm tách riêng; thanh kéo lọc theo khoảng điểm; lọc theo kỹ năng bắt buộc đã đạt, có bằng chứng, có kết quả trước; bộ lọc dựng sẵn "Tiềm năng cao" (từ 75), "Đủ kỹ năng bắt buộc", "Điểm bài làm cao" (từ 8,0); lưu bộ lọc riêng. Bấm vào điểm mở bảng giải thích. Biểu đồ phân bố điểm của toàn bộ ứng viên. Mặc định sắp xếp theo thời gian nộp đơn, người dùng chủ động chọn sắp theo AI.
- **Chấm bài:** chia đôi màn hình, bên trái là bài nộp, bên phải là phiếu chấm; tự lưu; phân công người chấm; cảnh báo khi hai người chấm lệch từ 3 điểm.
- **Bảng xếp hạng:** tổng điểm, điểm từng tiêu chí, cách tính, xếp lịch phỏng vấn, chọn người, công bố kết quả.
- **Báo cáo:** thời gian tuyển, tỷ lệ qua từng vòng, phân bố điểm, xuất Excel.

### 9.4. Nhà trường
- **Tổng quan:** hàng chờ duyệt kèm thời gian chờ, số sinh viên tham gia theo khoa, tỷ lệ được tuyển, doanh nghiệp trễ kết quả, xu hướng theo tháng, kỹ năng được cần nhiều.
- **Duyệt bài toán:** xem toàn bộ nội dung, danh sách kiểm tra (đề rõ ràng, khối lượng hợp lý, tiêu chí đo được, quyền lợi minh bạch, điều khoản công bằng), so sánh với phiên bản trước, bình luận theo từng mục; duyệt, yêu cầu sửa hoặc từ chối, bắt buộc có lý do.
- **Xác minh doanh nghiệp** và **quản lý sinh viên:** nhập từ Excel (xem trước, báo lỗi từng dòng), xác minh, khóa tài khoản.
- **Giám sát:** mọi bài toán đang chạy, vi phạm hạn, yêu cầu phúc tra, báo cáo vi phạm.
- **Báo cáo:** theo học kỳ, khoa, ngành, doanh nghiệp; xuất Excel.
- **Quản trị:** khoa, ngành, kỹ năng, cài đặt hệ thống, tài khoản cán bộ, nhật ký thao tác có lọc.
- **Giám sát AI:** phân bố điểm theo khoa và ngành, tỷ lệ được chọn theo từng khoảng điểm, phản hồi "điểm chưa đúng", phiên bản thuật toán, chỉnh trọng số (tạo phiên bản mới, có lý do, không sửa điểm cũ), công tắc tắt toàn bộ AI.

## 10. Bảo mật

- Mật khẩu băm bằng thuật toán mặc định an toàn của Better Auth hoặc Argon2id. Cookie `HttpOnly`, `Secure`, `SameSite=Lax`. Chống CSRF.
- Đăng ký công khai chỉ cho `STUDENT` và `COMPANY`. Tài khoản `SCHOOL` đầu tiên tạo bằng lệnh CLI; không có mật khẩu mặc định ngoài dữ liệu demo.
- Kiểm tra quyền trên từng bản ghi để chặn truy cập chéo (IDOR). Có test riêng cho phần này.
- File: kiểm tra loại thật theo nội dung, tối đa 20 MB, đổi tên ngẫu nhiên, tải xuống qua đường dẫn có ký và có hạn, kiểm tra quyền trước khi ký.
- Link Git và demo chỉ nhận `https`; server không tự truy cập link người dùng nhập.
- Nội dung soạn thảo được làm sạch trước khi hiển thị. Có CSP và các header bảo mật.
- Log dạng JSON, có `requestId`, không ghi mật khẩu, token hay dữ liệu cá nhân.

## 11. Dữ liệu mẫu

`npm run db:seed` tạo dữ liệu tiếng Việt hợp lý, chạy lại nhiều lần không lỗi: 1 trường, 5 khoa, 12 ngành, 40 kỹ năng, 60 sinh viên, 12 doanh nghiệp, 30 bài toán phủ mọi trạng thái, 250 đơn, 100 bài nộp có điểm, cùng phỏng vấn, phúc tra, thông báo và nhật ký trải đều 6 tháng. Tên doanh nghiệp và sinh viên là hư cấu. In ra 3 tài khoản demo, mỗi vai trò một tài khoản. Chặn seed khi `NODE_ENV=production`.

## 12. Chất lượng

- **Unit test:** tính điểm, xếp hạng, bằng điểm, state machine, phân quyền, công thức so khớp (gồm ví dụ 76 điểm, thiếu thành phần, chia lại trọng số).
- **Test AI:** đổi tên, giới tính, ngày sinh, ảnh thì điểm không đổi; thêm kỹ năng bắt buộc còn thiếu thì điểm không giảm; bộ 20 cặp hồ sơ và bài toán gắn nhãn sẵn, cặp phù hợp phải có điểm cao hơn cặp không phù hợp ở ít nhất 85% số so sánh.
- **Integration test** với PostgreSQL và Redis thật: giới hạn số suất khi chạy song song, nộp sát hạn, xóa dữ liệu hết hạn, IDOR.
- **E2E:** một kịch bản đi hết luồng cả 3 vai trò, từ tạo bài toán đến công bố kết quả; một kịch bản nhà trường yêu cầu sửa; một kịch bản phúc tra.
- Đạt WCAG 2.1 AA: dùng được bằng bàn phím, focus rõ, có nhãn. Hiển thị tốt ở 375, 768, 1280 và 1536 px.
- Lighthouse trang chủ bản production: Performance từ 80 trên mobile, Accessibility từ 95.
- GitHub Actions: lint, typecheck, test, build.

## 13. Điều kiện hoàn thành

- [ ] `docker compose up` chạy đủ dịch vụ trên máy sạch, tự chạy migration.
- [ ] `lint`, `typecheck`, `test`, `test:e2e`, `build` đều đạt.
- [ ] Đăng nhập được 3 tài khoản demo; mở mọi mục trong menu không có lỗi 404, 500 hay lỗi console.
- [ ] Đi hết luồng thật: tạo → duyệt → ứng tuyển → lọc → nộp → chấm → xếp hạng → công bố.
- [ ] Sinh viên thấy % phù hợp kèm giải thích; doanh nghiệp lọc được theo điểm tiềm năng; tắt AI thì hệ thống vẫn chạy đủ luồng.
- [ ] Không còn `TODO`, dữ liệu giả trong component hay nút không hoạt động.
- [ ] Đã chụp và tự xem lại ảnh màn hình trang chủ và dashboard của 3 vai trò ở 375 px và 1280 px, sửa hết lỗi tràn chữ, chồng lấn và khoảng trống lớn.
- [ ] Có `README.md`, `.env.example`, `docs/DECISIONS.md`, `docs/ERD.md` (Mermaid), `docs/API.md`, `docs/RUNBOOK.md` (cài đặt, sao lưu, khôi phục, rollback) và 5 bản ghi ADR trong `docs/adr/`.

Khi xong, báo cáo ngắn: cách chạy, tài khoản demo, kết quả từng mục ở trên, và những gì chưa đạt.

**Bắt đầu thực hiện ngay.**
