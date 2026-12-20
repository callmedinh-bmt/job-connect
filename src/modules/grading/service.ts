import type { Actor } from "@/lib/session";
import type { Clock } from "../common/types";
import type { SaveScoresInput } from "./dto";

const ni = (): never => { throw new Error("not implemented"); };

/**
 * ===== Chấm điểm (COMPANY) =====
 * assignGraders: OWNER|RECRUITER của công ty; challenge phải GRADING; graderIds phải là thành viên công ty vai trò OWNER hoặc REVIEWER (không thì VALIDATION);
 *   tạo grading_assignments cho mỗi (đơn SUBMITTED hoặc sau đó × grader), idempotent (chạy lại không trùng).
 * saveScores: chỉ grader đã được phân công cho đơn đó (không thì FORBIDDEN); challenge GRADING; mọi điểm 0..10 bước 0,5; criterionId thuộc challenge;
 *   lưu/ghi đè theo (đơn, tiêu chí, grader) — cho phép lưu một phần (tự lưu); lưu submissionVersion = phiên bản cuối. Không cho sửa sau khi assignment DONE (CONFLICT).
 * finishAssignment: cần grader đã chấm đủ mọi tiêu chí (VALIDATION nêu tiêu chí thiếu); assignment → DONE. Khi mọi assignment của đơn DONE:
 *   đơn SUBMITTED → GRADED và upsert results (total theo scoring.aggregateScores, breakdown theo tiêu chí, gradersCount). Trả { appGraded, disagreements } (cảnh báo lệch >= 3 điểm).
 * getRanking: thành viên công ty; trả danh sách đã xếp hạng theo scoring.rankSubmissions (total, điểm từng tiêu chí, submittedAt).
 * selectCandidates: OWNER|RECRUITER; đơn GRADED hoặc INTERVIEW → SELECTED; KHÓA challenge, số SELECTED tổng không vượt positions (QUOTA_EXCEEDED, all-or-nothing).
 * publishResults: OWNER|RECRUITER; challenge GRADING; mọi đơn đã nộp (SUBMITTED trở đi) phải đã GRADED trở lên (còn đơn SUBMITTED chưa chấm xong → VALIDATION nêu số lượng);
 *   đơn GRADED/INTERVIEW chưa được chọn → NOT_SELECTED; ghi results.rank (competition ranking) + publishedAt + feedback; challenge → CLOSED, đặt resultsPublishedAt;
 *   đặt retentionExpiresAt = publishedAt + appeal.windowDays + RETENTION_DAYS cho đơn không SELECTED và retainConsent=false; thông báo từng sinh viên đã nộp. Chỉ một lần (lần hai → INVALID_TRANSITION).
 */
export async function assignGraders(_actor: Actor, _challengeId: string, _graderIds: string[]): Promise<{ assigned: number }> { return ni(); }
export async function saveScores(_actor: Actor, _applicationId: string, _input: SaveScoresInput): Promise<void> { return ni(); }
export async function finishAssignment(_actor: Actor, _applicationId: string): Promise<{ appGraded: boolean; disagreements: { criterionId: string; diff: number }[] }> { return ni(); }
export async function getRanking(_actor: Actor, _challengeId: string): Promise<{ applicationId: string; rank: number; total: number; perCriterion: Record<string, number>; submittedAt: Date }[]> { return ni(); }
export async function selectCandidates(_actor: Actor, _challengeId: string, _applicationIds: string[]): Promise<{ selected: number }> { return ni(); }
export async function publishResults(_actor: Actor, _challengeId: string, _feedback?: Record<string, string>, _clock?: Clock): Promise<{ published: number }> { return ni(); }

/**
 * ===== Kết quả cho sinh viên =====
 * getStudentResult: chỉ sinh viên chủ đơn VÀ chỉ sau khi công bố (trước đó FORBIDDEN). Trả điểm từng tiêu chí, nhận xét, total, rank, tổng số người nộp,
 * và phân bố điểm ẩn danh (mảng đếm theo khoảng điểm 0-10), điểm trung bình. KHÔNG trả tên, id, bài của người khác.
 * submitAppeal: sinh viên chủ đơn, đã công bố, trong appeal.windowDays (5) ngày kể từ publishedAt (quá hạn → DEADLINE_PASSED), chỉ một lần (CONFLICT). reason bắt buộc.
 * replyAppeal: COMPANY thành viên công ty của bài; appeal OPEN → COMPANY_REPLIED.
 * resolveAppeal: SCHOOL; decision UPHELD|ADJUSTED kèm resolution bắt buộc; ghi audit. Trả OPEN/COMPANY_REPLIED → RESOLVED_*.
 */
export async function getStudentResult(_actor: Actor, _applicationId: string): Promise<Record<string, unknown>> { return ni(); }
export async function submitAppeal(_actor: Actor, _applicationId: string, _reason: string, _clock?: Clock): Promise<{ id: string }> { return ni(); }
export async function replyAppeal(_actor: Actor, _appealId: string, _reply: string): Promise<void> { return ni(); }
export async function resolveAppeal(_actor: Actor, _appealId: string, _decision: "UPHELD" | "ADJUSTED", _resolution: string): Promise<void> { return ni(); }
