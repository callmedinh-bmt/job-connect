# JobConnect API v1

Mọi phản hồi thành công được bọc trong `{ "data": ... }`.
Mọi lỗi theo định dạng `{ "error": { "code": "...", "message": "...", "fields?": {...}, "requestId": "..." } }`.
Phân trang con trỏ (cursor) trả `{ "items": [...], "nextCursor": string | null }`.

---

## Nhà trường (`/api/v1/school`)

### 1. Xác minh doanh nghiệp

| Method | Path | Vai trò | Query / Body | Kết quả |
|---|---|---|---|---|
| GET | `/api/v1/school/companies` | `SCHOOL` | Query: `status?`, `q?`, `cursor?`, `limit?` | `Page<CompanyListItem>` |
| GET | `/api/v1/school/companies/[id]` | `SCHOOL` | — | Chi tiết doanh nghiệp + lịch sử xác minh + thành viên |
| POST | `/api/v1/school/companies/[id]/verify` | `SCHOOL` | Body: `{ note? }` | `{ verified: true }` |
| POST | `/api/v1/school/companies/[id]/reject` | `SCHOOL` | Body: `{ reason }` | `{ rejected: true }` |
| POST | `/api/v1/school/companies/[id]/suspend` | `SCHOOL` | Body: `{ reason }` | `{ suspended: true }` |

### 2. Sinh viên, tài khoản & nhập Excel

| Method | Path | Vai trò | Query / Body | Kết quả |
|---|---|---|---|---|
| GET | `/api/v1/school/students` | `SCHOOL` | Query: `facultyId?`, `majorId?`, `verified?`, `status?`, `q?`, `cursor?`, `limit?` | `Page<StudentListItem>` |
| POST | `/api/v1/school/students/verify` | `SCHOOL` | Body: `{ studentIds: string[] }` | `{ verified: number }` |
| POST | `/api/v1/school/students/[id]/verify` | `SCHOOL` | — | `{ verified: number }` |
| POST | `/api/v1/school/students/import/preview` | `SCHOOL` | `multipart/form-data` trường `file` (`.xlsx`) | `{ mode: "preview", totalRows, validCount, invalidCount, rows }` |
| POST | `/api/v1/school/students/import/commit` | `SCHOOL` | `multipart/form-data` trường `file` (`.xlsx`) | `{ mode: "commit", totalRows, importedCount, skippedCount, importedStudentIds, rows }` |
| POST | `/api/v1/school/users/[id]/lock` | `SCHOOL` | Body: `{ reason? }` | `{ locked: true }` |
| POST | `/api/v1/school/users/[id]/unlock` | `SCHOOL` | Body: `{ reason? }` | `{ unlocked: true }` |

### 3. Danh mục (Khoa, Ngành, Kỹ năng)

| Method | Path | Vai trò | Query / Body | Kết quả |
|---|---|---|---|---|
| GET | `/api/v1/school/catalog/faculties` | `SCHOOL` | Query: `schoolId?` | Danh sách khoa |
| POST | `/api/v1/school/catalog/faculties` | `SCHOOL` | Body: `{ schoolId?, name, code }` | `{ id }` (`201`) |
| PATCH | `/api/v1/school/catalog/faculties/[id]` | `SCHOOL` | Body: `{ name?, code? }` | `{ updated: true }` |
| DELETE | `/api/v1/school/catalog/faculties/[id]` | `SCHOOL` | — | `{ deleted: true }` (`409 CONFLICT` nếu đang dùng) |
| GET | `/api/v1/school/catalog/majors` | `SCHOOL` | Query: `facultyId?` | Danh sách ngành |
| POST | `/api/v1/school/catalog/majors` | `SCHOOL` | Body: `{ facultyId, name, code }` | `{ id }` (`201`) |
| PATCH | `/api/v1/school/catalog/majors/[id]` | `SCHOOL` | Body: `{ facultyId?, name?, code? }` | `{ updated: true }` |
| DELETE | `/api/v1/school/catalog/majors/[id]` | `SCHOOL` | — | `{ deleted: true }` (`409 CONFLICT` nếu đang dùng) |
| GET | `/api/v1/school/catalog/skills` | `SCHOOL` | Query: `q?`, `category?`, `cursor?`, `limit?` | `Page<Skill>` |
| POST | `/api/v1/school/catalog/skills` | `SCHOOL` | Body: `{ name, slug?, category? }` | `{ id }` (`201`) |
| PATCH | `/api/v1/school/catalog/skills/[id]` | `SCHOOL` | Body: `{ name?, slug?, category? }` | `{ updated: true }` |
| DELETE | `/api/v1/school/catalog/skills/[id]` | `SCHOOL` | — | `{ deleted: true }` (`409 CONFLICT` nếu đang dùng) |

### 4. Cài đặt hệ thống & Cán bộ nhà trường

| Method | Path | Vai trò | Query / Body | Kết quả |
|---|---|---|---|---|
| GET | `/api/v1/school/settings` | `SCHOOL` | — | Bản đồ khóa `SETTING_DEFAULTS` và giá trị hiện tại |
| PATCH | `/api/v1/school/settings` | `SCHOOL` | Body: `{ key, value }` | `{ key, value }` |
| GET | `/api/v1/school/staff` | `SCHOOL` | Query: `status?`, `q?`, `cursor?`, `limit?` | `Page<StaffUser>` |
| POST | `/api/v1/school/staff` | `SCHOOL` | Body: `{ name, email }` | `{ id, name, email, role, status, temporaryPassword }` (`201`) |
| POST | `/api/v1/school/staff/[id]/lock` | `SCHOOL` | Body: `{ reason? }` | `{ locked: true }` |
| POST | `/api/v1/school/staff/[id]/unlock` | `SCHOOL` | Body: `{ reason? }` | `{ unlocked: true }` |

### 5. Nhật ký, Giám sát, Phúc tra & Báo cáo vi phạm

| Method | Path | Vai trò | Query / Body | Kết quả |
|---|---|---|---|---|
| GET | `/api/v1/school/audit-logs` | `SCHOOL` | Query: `actorId?`, `action?`, `entityType?`, `entityId?`, `from?`, `to?`, `cursor?`, `limit?` | `Page<AuditLog>` |
| GET | `/api/v1/school/monitoring` | `SCHOOL` | Query: `view?` (`active` \| `overdue`), `status?`, `q?`, `cursor?`, `limit?` | `Page<ActiveChallenge \| OverdueChallenge>` |
| GET | `/api/v1/school/appeals` | `SCHOOL` | Query: `status?`, `challengeId?`, `cursor?`, `limit?` | `Page<Appeal>` |
| GET | `/api/v1/school/appeals/[id]` | `SCHOOL` | — | Chi tiết phúc tra + điểm chấm + nhận xét |
| POST | `/api/v1/school/appeals/[id]/resolve` | `SCHOOL` | Body: `{ decision: "UPHELD" \| "ADJUSTED", resolution }` | `{ resolved: true }` |
| GET | `/api/v1/school/reports` | `SCHOOL` | Query: `status?`, `challengeId?`, `cursor?`, `limit?` | `Page<ViolationReport>` |
| POST | `/api/v1/school/reports` | `STUDENT`, `COMPANY` | Body: `{ challengeId, reason }` | `{ id }` (`201`) |
| POST | `/api/v1/school/reports/[id]/resolve` | `SCHOOL` | Body: `{ status: "RESOLVED" \| "DISMISSED", resolution }` | `{ resolved: true }` |

### 6. Giám sát AI & Hàng đợi

| Method | Path | Vai trò | Query / Body | Kết quả |
|---|---|---|---|---|
| GET | `/api/v1/school/ai/distribution` | `SCHOOL` | Query: `challengeId?`, `facultyId?`, `majorId?` | `{ byFaculty, byMajor, selectionRatesByBand }` |
| GET | `/api/v1/school/ai/feedback` | `SCHOOL` | Query: `status?`, `challengeId?`, `cursor?`, `limit?` | `Page<MatchFeedback>` |
| POST | `/api/v1/school/ai/feedback/[id]/review` | `SCHOOL` | Body: `{ note? }` | `{ reviewed: true }` |
| GET | `/api/v1/school/ai/versions` | `SCHOOL` | — | Danh sách `algorithm_versions` |
| POST | `/api/v1/school/ai/versions` | `SCHOOL` | Body: `{ weights: { required, content, preferred, conditions }, reason }` | `{ id, version, weights }` (`201`) |
| PATCH | `/api/v1/school/ai/enabled` | `SCHOOL` | Body: `{ enabled: boolean }` | `{ enabled: boolean }` |
| GET | `/api/v1/school/queue` | `SCHOOL` | — | `{ counts, failed }` (tối đa 50 job hỏng, ẩn dữ liệu nhạy cảm) |

---

## Xuất Excel (`/api/v1/exports`)

| Method | Path | Vai trò | Query / Body | Kết quả |
|---|---|---|---|---|
| POST | `/api/v1/exports` | `COMPANY`, `SCHOOL` | Body: `{ kind: "applicants" \| "ranking" \| "students" \| "companies" \| "audit" \| "report-term", params?: Record<string, unknown> }` | `{ id }` (`201`) |
| GET | `/api/v1/exports/[id]` | `COMPANY`, `SCHOOL` (chỉ chủ job) | — | `{ id, kind, status, downloadUrl?, error?, createdAt, updatedAt }` |

---

## Bài toán (`/api/v1/challenges`)

| Method | Path | Vai trò | Query / Body | Kết quả |
|---|---|---|---|---|
| GET | `/api/v1/challenges` | Công khai (`public: true`, rate-limit) | Query: `q?`, `field?`, `skillIds?`, `workMode?`, `location?`, `benefitMin?`, `deadlineBefore?`, `maxHours?`, `minFit?`, `sort?`, `cursor?`, `limit?` | `Page<ChallengeCard>` (thêm `fitScore`, `bookmarked` nếu SV đã đăng nhập) |
| POST | `/api/v1/challenges` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `ChallengeDraftInput` | `{ id }` (`201`) |
| GET | `/api/v1/challenges/company` | `COMPANY` | Query: `status?`, `q?`, `cursor?`, `limit?` | `Page<CompanyChallengeSummary>` |
| GET | `/api/v1/challenges/[id]` | Công khai (`public: true`, rate-limit) | — | Chi tiết bài toán + kỹ năng + tiêu chí + hỏi đáp + số đơn |
| PATCH | `/api/v1/challenges/[id]` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `ChallengeDraftInput` | `{ updated: true }` |
| POST | `/api/v1/challenges/[id]/submit-review` | `COMPANY` (`OWNER`, `RECRUITER`) | — | `{ submitted: true }` |
| POST | `/api/v1/challenges/[id]/cancel` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `{ reason }` | `{ cancelled: true }` |
| POST | `/api/v1/challenges/[id]/clone` | `COMPANY` (`OWNER`, `RECRUITER`) | — | `{ id }` (`201`) |
| POST | `/api/v1/challenges/[id]/advance` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `{ to: ChallengeStatus }` | `{ status }` |
| POST | `/api/v1/challenges/[id]/review` | `SCHOOL` | Body: `{ decision, reason, checklist?, sectionComments? }` | `{ decision }` |
| GET | `/api/v1/challenges/[id]/questions` | Công khai (`public: true`, rate-limit) | — | Danh sách câu hỏi & trả lời |
| POST | `/api/v1/challenges/[id]/questions` | Đã đăng nhập | Body: `{ question }` | `{ id }` (`201`) |
| POST | `/api/v1/challenges/[id]/questions/[questionId]/answer` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `{ answer }` | `{ answered: true }` |
| POST | `/api/v1/challenges/[id]/bookmark` | Đã đăng nhập | — | `{ bookmarked: boolean }` |

## Đơn ứng tuyển & Bài nộp (`/api/v1/applications`, `/api/v1/submissions`)

| Method | Path | Vai trò | Query / Body | Kết quả |
|---|---|---|---|---|
| GET | `/api/v1/applications` | `STUDENT` | — | Danh sách đơn ứng tuyển của sinh viên |
| POST | `/api/v1/applications` | `STUDENT` | Body: `{ challengeId, motivation?, cvId?, consents }` | `{ id }` (`201`) |
| GET | `/api/v1/applications/[id]` | `STUDENT`, `COMPANY`, `SCHOOL` | — | Chi tiết đơn + lịch sử trạng thái |
| POST | `/api/v1/applications/[id]/withdraw` | `STUDENT` | — | `{ withdrawn: true }` |
| GET | `/api/v1/applications/challenge/[challengeId]` | `COMPANY` | Query: `q?`, `status?`, `skillIds?`, `majorId?`, `minGpa?`, `fitMin?`, `fitMax?`, `potentialMin?`, `workScoreMin?`, `requiredMet?`, `hasEvidence?`, `hasPrevious?`, `sort?`, `cursor?`, `limit?` | `Page<ApplicantItem>` |
| POST | `/api/v1/applications/challenge/[challengeId]/shortlist` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `{ applicationIds: string[] }` | `{ shortlisted: number, slotsLeft: number }` |
| POST | `/api/v1/applications/challenge/[challengeId]/reject` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `{ applicationIds: string[], reason }` | `{ rejected: number }` |
| POST | `/api/v1/submissions/[applicationId]` | `STUDENT` | Body: `SubmissionInput` | `{ version: number }` (`201`) |
| GET | `/api/v1/submissions/[applicationId]/versions` | `STUDENT`, `COMPANY`, `SCHOOL` | — | Danh sách các phiên bản bài nộp |

## Chấm bài, Xếp hạng & Phúc tra (`/api/v1/grading`)

| Method | Path | Vai trò | Query / Body | Kết quả |
|---|---|---|---|---|
| POST | `/api/v1/grading/challenges/[challengeId]/assign` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `{ graderIds: string[] }` | `{ assigned: number }` |
| PUT | `/api/v1/grading/applications/[applicationId]/scores` | `COMPANY` (người chấm được phân công) | Body: `{ entries: [{ criterionId, score, comment? }] }` | `{ saved: true }` |
| POST | `/api/v1/grading/applications/[applicationId]/finish` | `COMPANY` (người chấm được phân công) | — | `{ finished: true }` |
| GET | `/api/v1/grading/challenges/[challengeId]/ranking` | `COMPANY`, `SCHOOL` | — | Bảng xếp hạng + điểm từng tiêu chí + cảnh báo lệch điểm |
| POST | `/api/v1/grading/challenges/[challengeId]/select` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `{ applicationIds: string[] }` | `{ selected: number }` |
| POST | `/api/v1/grading/challenges/[challengeId]/publish` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `{ feedback?: Record<applicationId, string> }` | `{ published: number }` |
| GET | `/api/v1/grading/applications/[applicationId]/result` | `STUDENT` | — | Kết quả chi tiết, thứ hạng và phân bố điểm ẩn danh |
| POST | `/api/v1/grading/applications/[applicationId]/appeals` | `STUDENT` | Body: `{ reason }` | `{ id }` (`201`) |
| POST | `/api/v1/grading/appeals/[appealId]/reply` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `{ reply }` | `{ replied: true }` |
| POST | `/api/v1/grading/appeals/[appealId]/resolve` | `SCHOOL` | Body: `{ decision: "UPHELD" \| "ADJUSTED", resolution }` | `{ resolved: true }` |

## Phỏng vấn (`/api/v1/interviews`)

| Method | Path | Vai trò | Query / Body | Kết quả |
|---|---|---|---|---|
| GET | `/api/v1/interviews` | `STUDENT`, `COMPANY` | Query: `challengeId?`, `status?`, `upcomingOnly?` (mặc định `true`) | Danh sách lịch phỏng vấn |
| POST | `/api/v1/interviews` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `{ applicationId, scheduledAt, durationMinutes?, location }` | `InterviewSummary` (`201`) |
| POST | `/api/v1/interviews/[id]/respond` | `STUDENT` | Body: `{ action: "CONFIRM" \| "REQUEST_RESCHEDULE", note? }` | `{ id, status, studentNote }` |
| PATCH | `/api/v1/interviews/[id]/reschedule` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `{ scheduledAt, durationMinutes?, location? }` | `InterviewSummary` |
| POST | `/api/v1/interviews/[id]/cancel` | `COMPANY` (`OWNER`, `RECRUITER`) | Body: `{ reason? }` | `{ id, status: "CANCELLED" }` |
| POST | `/api/v1/interviews/[id]/done` | `COMPANY` (`OWNER`, `RECRUITER`) | — | `{ id, status: "DONE" }` |

## Bài đã lưu & Thông báo (`/api/v1/bookmarks`, `/api/v1/notifications`)

| Method | Path | Vai trò | Query / Body | Kết quả |
|---|---|---|---|---|
| GET | `/api/v1/bookmarks` | Đã đăng nhập | Query: `cursor?`, `limit?` | `Page<BookmarkedChallenge>` |
| POST | `/api/v1/bookmarks/[challengeId]` | Đã đăng nhập | — | `{ bookmarked: boolean }` |
| GET | `/api/v1/notifications` | Đã đăng nhập | Query: `cursor?`, `limit?`, `unreadOnly?` | `Page<NotificationItem> & { unreadCount }` |
| POST | `/api/v1/notifications/[id]/read` | Đã đăng nhập | — | `{ read: true }` |
| POST | `/api/v1/notifications/read-all` | Đã đăng nhập | — | `{ updated: number }` |
| GET | `/api/v1/notifications/preferences` | Đã đăng nhập | — | Danh sách cấu hình kênh nhận thông báo |
| PUT | `/api/v1/notifications/preferences` | Đã đăng nhập | Body: `{ type, email, inApp }` | `{ updated: true }` |

## Bảng điều khiển & Báo cáo (`/api/v1/dashboards`, `/api/v1/reports`)

| Method | Path | Vai trò | Query / Body | Kết quả |
|---|---|---|---|---|
| GET | `/api/v1/dashboards/student` | `STUDENT` | — | Tiến độ hồ sơ, đơn theo trạng thái, hạn nộp gần nhất, 5 bài phù hợp, kỹ năng thiếu, điểm TB theo nhóm tiêu chí, lịch PV, hoạt động gần đây |
| GET | `/api/v1/dashboards/company` | `COMPANY` | — | Phễu ứng tuyển (kèm kỳ trước 30 ngày), đơn theo ngày 30 ngày, bài chờ chấm, hạn công bố kết quả, so sánh giữa các bài, việc cần xử lý |
| GET | `/api/v1/dashboards/school` | `SCHOOL` | — | Hàng chờ duyệt kèm thời gian chờ, SV theo khoa, tỷ lệ tuyển (kèm kỳ trước 30 ngày), DN trễ kết quả, xu hướng 6 tháng, kỹ năng được cần nhiều |
| GET | `/api/v1/reports/company` | `COMPANY` | Query: `from?`, `to?`, `companyId?` | Thời gian tuyển, tỷ lệ qua từng vòng, phân bố điểm |
| GET | `/api/v1/reports/school` | `SCHOOL` | Query: `term?`, `facultyId?`, `majorId?`, `companyId?` | Tổng quan + theo khoa, ngành, doanh nghiệp + phân bố điểm |
