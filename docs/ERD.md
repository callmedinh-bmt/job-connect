# Sơ đồ quan hệ (ERD)

Nguồn: `src/modules/*/schema.ts` và `drizzle/*.sql`. Khóa chính `uuid` (UUIDv7); mọi bảng có `created_at`, `updated_at` (`timestamptz`) trừ khi ghi khác (`audit_logs` chỉ có `created_at`; `bookmarks`, `notification_preferences` có cả hai). Sơ đồ chỉ liệt kê cột chính. Tổng 44 bảng, chia 6 nhóm.

## 1. Định danh và tổ chức

```mermaid
erDiagram
    users ||--o{ sessions : "có"
    users ||--o{ accounts : "có"
    schools ||--o{ faculties : "gồm"
    faculties ||--o{ majors : "gồm"
    companies ||--o{ company_members : "có"
    users ||--o{ company_members : "thuộc"
    companies ||--o{ company_verifications : "gửi xác minh"
    users ||--o{ company_verifications : "reviewed_by"

    users {
        uuid id PK
        text email UK
        enum role "STUDENT|COMPANY|SCHOOL"
        enum status "ACTIVE|LOCKED"
        bool email_verified
    }
    sessions { uuid id PK
        text token UK
        timestamptz expires_at }
    accounts { uuid id PK
        text provider_id
        text password }
    verifications { uuid id PK
        text identifier
        timestamptz expires_at }
    schools { uuid id PK
        text code UK }
    faculties { uuid id PK
        uuid school_id FK
        text code "UK(school_id, code)" }
    majors { uuid id PK
        uuid faculty_id FK
        text code "UK(faculty_id, code)" }
    skills { uuid id PK
        text slug UK
        text category }
    companies { uuid id PK
        text slug UK
        enum status "PENDING|VERIFIED|REJECTED|SUSPENDED" }
    company_members { uuid id PK
        uuid company_id FK
        uuid user_id FK
        enum role "OWNER|RECRUITER|REVIEWER" }
    company_verifications { uuid id PK
        uuid company_id FK
        enum status
        uuid reviewed_by FK }
```

`verifications` (token xác minh email, đặt lại mật khẩu của Better Auth) không có khóa ngoại, liên kết lỏng qua `identifier`.

## 2. Hồ sơ sinh viên

```mermaid
erDiagram
    users ||--o| student_profiles : "1-1"
    schools |o--o{ student_profiles : ""
    faculties |o--o{ student_profiles : ""
    majors |o--o{ student_profiles : ""
    student_profiles ||--o{ student_skills : "có"
    skills ||--o{ student_skills : ""
    student_profiles ||--o{ student_projects : "có"
    student_profiles ||--o{ student_cvs : "có"

    student_profiles {
        uuid id PK
        uuid user_id FK,UK
        text student_code UK
        numeric gpa "0..4"
        smallint year_of_study "1..8"
        smallint hours_per_week "0..80"
        smallint completeness "0..100"
        bool share_results_enabled
        bool ai_score_visible
        timestamptz verified_at
        text content_hash
    }
    student_skills { uuid student_id FK
        uuid skill_id FK
        smallint level "1..5"
        text evidence_url }
    student_projects { uuid student_id FK
        enum kind "PROJECT|CERTIFICATE|EXPERIENCE"
        uuid_array skill_ids }
    student_cvs { uuid student_id FK
        text file_key
        bool is_default }
```

## 3. Bài toán

```mermaid
erDiagram
    companies ||--o{ challenges : "đăng"
    users ||--o{ challenges : "created_by"
    challenges ||--o{ challenge_skills : "yêu cầu"
    skills ||--o{ challenge_skills : ""
    challenges ||--o{ challenge_criteria : "3..8 tiêu chí"
    challenges ||--o{ challenge_attachments : ""
    challenges ||--o{ challenge_reviews : "duyệt"
    users ||--o{ challenge_reviews : "reviewer_id"
    challenges ||--o{ challenge_snapshots : "bản duyệt"
    challenges ||--o{ challenge_questions : "hỏi đáp"
    users ||--o{ challenge_questions : "asker_id"

    challenges {
        uuid id PK
        uuid company_id FK
        enum status "DRAFT..CLOSED|CANCELLED"
        smallint estimated_hours "1..400"
        smallint candidate_slots
        smallint positions "<= candidate_slots"
        timestamptz apply_deadline
        timestamptz submit_deadline
        timestamptz results_due_at
        timestamptz criteria_locked_at
        enum ip_ownership "STUDENT|COMPANY|SHARED"
        int ip_terms_version
        int version
    }
    challenge_skills { uuid challenge_id FK
        uuid skill_id FK
        enum kind "REQUIRED|PREFERRED"
        smallint level "1..5" }
    challenge_criteria { uuid challenge_id FK
        smallint position "UK(challenge_id, position)"
        smallint weight "1..100"
        text category }
    challenge_reviews { uuid challenge_id FK
        enum decision "APPROVE|REQUEST_CHANGES|REJECT"
        text reason "không rỗng" }
    challenge_snapshots { uuid challenge_id FK
        int version "UK(challenge_id, version)"
        jsonb data }
```

## 4. Ứng tuyển, bài nộp, chấm, phúc tra, phỏng vấn

```mermaid
erDiagram
    challenges ||--o{ applications : "nhận"
    student_profiles ||--o{ applications : "nộp"
    student_cvs |o--o{ applications : "cv_id"
    applications ||--o{ application_status_history : "lịch sử"
    applications ||--o{ consents : "đồng ý"
    users ||--o{ consents : ""
    users ||--o{ bookmarks : ""
    challenges ||--o{ bookmarks : ""
    applications ||--o{ submissions : "phiên bản"
    submissions ||--o{ submission_files : ""
    applications ||--o{ grading_assignments : "phân công"
    users ||--o{ grading_assignments : "grader_id"
    applications ||--o{ scores : ""
    challenge_criteria ||--o{ scores : ""
    users ||--o{ scores : "grader_id"
    applications ||--o| results : "1-1"
    applications ||--o| appeals : "1-1"
    applications ||--o{ interviews : ""

    applications {
        uuid id PK
        uuid challenge_id FK
        uuid student_id FK
        enum status "APPLIED..WITHDRAWN"
        bool retain_consent
        jsonb profile_snapshot
        text cv_copy_key
        timestamptz retention_expires_at
        timestamptz purged_at
        text status_reason "bắt buộc khi REJECTED"
    }
    application_status_history { uuid application_id FK
        enum from_status
        enum to_status
        uuid actor_id FK }
    consents { uuid user_id FK
        enum type "DATA_PROCESSING|RETAIN_PROFILE|IP_TERMS|SHARE_PREVIOUS_RESULTS|AI_SCORE_VISIBLE"
        bool granted
        text terms_version }
    submissions { uuid application_id FK
        int version "UK(application_id, version)"
        text repo_url "https"
        text demo_url "https"
        text video_url "https" }
    submission_files { uuid submission_id FK
        enum kind "REPORT|SOURCE|OTHER" }
    grading_assignments { uuid application_id FK
        uuid grader_id FK
        enum status "PENDING|DONE" }
    scores { uuid application_id FK
        uuid criterion_id FK
        uuid grader_id FK
        numeric score "0..10 bước 0,5"
        int submission_version }
    results { uuid application_id FK,UK
        numeric total "0..10"
        int rank
        jsonb breakdown
        timestamptz published_at }
    appeals { uuid application_id FK,UK
        enum status "OPEN|COMPANY_REPLIED|RESOLVED_UPHELD|RESOLVED_ADJUSTED" }
    interviews { uuid application_id FK
        timestamptz scheduled_at
        smallint duration_minutes "5..480"
        enum status "PROPOSED|CONFIRMED|RESCHEDULE_REQUESTED|DONE|CANCELLED" }
```

`appeals.challenge_id` và `results.challenge_id` (không vẽ) tham chiếu `challenges` để lọc nhanh.

## 5. AI so khớp

```mermaid
erDiagram
    student_profiles ||--o| profile_embeddings : "vector 384"
    challenges ||--o| challenge_embeddings : "vector 384"
    challenges ||--o{ match_scores : ""
    student_profiles ||--o{ match_scores : ""
    applications |o--o{ match_scores : "application_id"
    users ||--o{ match_feedback : "user_id"
    challenges ||--o{ match_feedback : ""
    student_profiles ||--o{ match_feedback : ""
    users |o--o{ algorithm_versions : "created_by"

    profile_embeddings { uuid student_id PK
        vector embedding "HNSW cosine"
        text content_hash
        text model_version }
    challenge_embeddings { uuid challenge_id PK
        vector embedding "HNSW cosine"
        text content_hash }
    match_scores {
        uuid challenge_id FK
        uuid student_id FK
        enum kind "LIVE|SNAPSHOT"
        smallint fit_score "0..100"
        smallint potential_score "0..100"
        jsonb components
        jsonb explanation
        int algorithm_version
        text input_hash
    }
    match_feedback { enum status "OPEN|REVIEWED"
        text message }
    algorithm_versions { int version UK
        jsonb weights
        text reason }
```

## 6. Thông báo, kiểm toán, báo cáo, cài đặt

```mermaid
erDiagram
    users ||--o{ notifications : ""
    users ||--o{ notification_preferences : ""
    users |o--o{ audit_logs : "actor_id"
    users |o--o{ system_settings : "updated_by"
    users ||--o{ violation_reports : "reporter_id"
    challenges ||--o{ violation_reports : ""
    users ||--o{ export_jobs : ""

    notifications { uuid user_id FK
        enum type
        text dedupe_key "UK(user_id, dedupe_key)"
        timestamptz read_at }
    notification_preferences { uuid user_id PK
        enum type PK
        bool email
        bool in_app }
    audit_logs { uuid actor_id FK
        text action
        text entity_type
        text entity_id
        jsonb before
        jsonb after
        text request_id }
    system_settings { text key PK
        jsonb value }
    violation_reports { enum status "OPEN|RESOLVED|DISMISSED"
        text reason }
    export_jobs { text kind
        enum status "PENDING|DONE|FAILED"
        text file_key }
```

## Ràng buộc quan trọng

| Ràng buộc | Nơi định nghĩa | Ý nghĩa |
|---|---|---|
| `applications_challenge_student_uq` | `application/schema.ts` | Mỗi sinh viên chỉ có một đơn cho mỗi bài toán |
| `applications_reject_reason_chk` | `application/schema.ts` | Trạng thái `REJECTED` bắt buộc có `status_reason` |
| `submissions_app_version_uq`, `submissions_https_chk` | `submission/schema.ts` | Phiên bản bài nộp không trùng; link chỉ `https` |
| `scores_uq`, `scores_range_chk` | `grading/schema.ts` | Một điểm cho mỗi (đơn, tiêu chí, người chấm); 0-10, bước 0,5 |
| `results.application_id` unique, `appeals.application_id` unique | `grading/schema.ts` | Một kết quả và tối đa một yêu cầu phúc tra mỗi đơn |
| `challenges_slots_chk` | `challenge/schema.ts` | `positions ≤ candidate_slots`, cả hai ≥ 1 |
| `challenges_cancel_chk` | `challenge/schema.ts` | `CANCELLED` bắt buộc có `cancel_reason` |
| `challenge_criteria_pos_uq`, `challenge_criteria_weight_chk` | `challenge/schema.ts` | Vị trí tiêu chí duy nhất; mỗi trọng số 1-100 |
| `match_scores_uq` | `matching/schema.ts` | Một điểm `LIVE` và một `SNAPSHOT` cho mỗi (bài toán, sinh viên) |
| `notifications_dedupe_uq` | `notification/schema.ts` | Chống gửi trùng thông báo (ví dụ nhắc hạn) |
| HNSW `vector_cosine_ops` | `matching/schema.ts` | Tìm ứng viên/bài toán gần nhất bằng pgvector |
| Index trigram `f_unaccent(lower(...))` | `drizzle/0002_*.sql` | Tìm tiếng Việt có dấu và không dấu (`challenges`, `companies`, `skills`, `users`) |

### Trigger (`drizzle/0002_constraints_and_triggers.sql`)

- **`audit_logs_no_update`, `audit_logs_no_delete`, `audit_logs_no_truncate`:** `audit_logs` chỉ cho thêm; UPDATE, DELETE, TRUNCATE đều bị chặn bằng `RAISE EXCEPTION` (`restrict_violation`).
- **`challenge_criteria_weight_guard_trg`:** chặn INSERT/UPDATE làm tổng trọng số tiêu chí của một bài toán vượt 100. Tổng đúng 100 do `challenge/validation.ts` kiểm khi gửi duyệt.
- **`challenge_criteria_lock_guard_trg`:** khi `challenges.criteria_locked_at` khác null (từ lúc duyệt), chặn INSERT/UPDATE/DELETE tiêu chí. Muốn sửa phải gửi duyệt lại (khi chưa có ai ứng tuyển).

### Khóa ngoại và xóa

- Không xóa được `companies` hoặc `users` khi còn `challenges` tham chiếu (`ON DELETE RESTRICT` ở `challenges.company_id`, `created_by`); `challenge_skills.skill_id`, `scores.criterion_id`, `scores.grader_id`, `grading_assignments.grader_id` cũng `RESTRICT`.
- Dữ liệu con của đơn (`submissions`, `scores`, `results`, `appeals`, `interviews`, `consents`, `match_scores`) xóa theo (`CASCADE`) khi xóa đơn; hồ sơ sinh viên xóa theo `users`.
- Hết hạn lưu (quy tắc 16): worker xóa bản sao hồ sơ/CV phía doanh nghiệp (`profile_snapshot`, `cv_copy_key`), đặt `purged_at`; hồ sơ gốc của sinh viên không đổi.
