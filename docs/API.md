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
