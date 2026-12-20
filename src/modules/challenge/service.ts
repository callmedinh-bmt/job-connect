import type { Actor } from "@/lib/session";
import type { ChallengeStatus } from "../common/enums";
import type { Clock, Page } from "../common/types";
import type { ChallengeDraftInput, PublicFilter, ReviewDecisionInput } from "./dto";

const ni = (): never => { throw new Error("not implemented"); };

/**
 * ===== Quyền (policy) =====
 * - Tạo/sửa/gửi duyệt/hủy/nhân bản: actor.role=COMPANY, là thành viên (OWNER hoặc RECRUITER) của công ty sở hữu bài toán.
 *   REVIEWER chỉ xem. Người khác công ty → NOT_FOUND (không lộ sự tồn tại), không phải thành viên → FORBIDDEN.
 * - Công ty phải có status VERIFIED mới tạo/gửi duyệt được (FORBIDDEN, message nêu rõ "chưa được xác minh").
 * - Công ty có bài toán GRADING quá resultsDueAt mà chưa công bố → không tạo/gửi duyệt bài mới (FORBIDDEN, message nêu lý do trễ kết quả).
 * - Duyệt (decideReview): chỉ SCHOOL. Mọi chuyển trạng thái chạy trong transaction, khóa bản ghi (FOR UPDATE), ghi audit_logs, tạo notification.
 */

/** Tạo bản nháp (DRAFT). Mọi trường tùy chọn, lưu thô. Trả id. */
export async function createChallenge(_actor: Actor, _input: ChallengeDraftInput): Promise<{ id: string }> { return ni(); }

/** Chỉ khi DRAFT hoặc CHANGES_REQUESTED. Thay toàn bộ skills/criteria nếu có trong input. expectedVersion lệch → CONFLICT (khóa lạc quan). Tăng version. */
export async function updateChallenge(_actor: Actor, _id: string, _input: ChallengeDraftInput, _expectedVersion?: number): Promise<{ version: number }> { return ni(); }

/**
 * DRAFT|CHANGES_REQUESTED → PENDING_REVIEW. Chạy validateForSubmission với giới hạn giờ từ settings "challenge.maxEstimatedHours";
 * có lỗi → AppError VALIDATION kèm fields. Lưu challenge_snapshots (version hiện tại) để nhà trường so sánh. Thông báo cho mọi SCHOOL.
 */
export async function submitForReview(_actor: Actor, _id: string, _clock?: Clock): Promise<void> { return ni(); }

/** Hủy từ DRAFT..IN_PROGRESS, bắt buộc reason. Đơn đang mở (APPLIED/SHORTLISTED) → REJECTED với lý do "Bài toán đã bị hủy"; thông báo sinh viên. */
export async function cancelChallenge(_actor: Actor, _id: string, _reason: string): Promise<void> { return ni(); }

/** Nhân bản thành DRAFT mới (title thêm " (bản sao)"), giữ skills và criteria, bỏ mốc thời gian. */
export async function cloneChallenge(_actor: Actor, _id: string): Promise<{ id: string }> { return ni(); }

/**
 * Nhà trường duyệt. Chỉ từ PENDING_REVIEW. APPROVE → APPROVED và đặt criteriaLockedAt (khóa tiêu chí vĩnh viễn, DB trigger chặn sửa);
 * REQUEST_CHANGES → CHANGES_REQUESTED; REJECT → REJECTED. reason bắt buộc. Ghi challenge_reviews, audit, thông báo cho người tạo.
 */
export async function decideReview(_actor: Actor, _id: string, _input: ReviewDecisionInput): Promise<void> { return ni(); }

/**
 * Chuyển bước thủ công của doanh nghiệp: OPEN→SCREENING (đóng nhận đơn sớm), SCREENING→IN_PROGRESS (bắt đầu làm bài, cần ≥1 đơn SHORTLISTED),
 * IN_PROGRESS→GRADING (đóng nộp sớm; đơn SHORTLISTED chưa nộp → FORFEITED). Bước khác → INVALID_TRANSITION.
 */
export async function advanceChallenge(_actor: Actor, _id: string, _to: ChallengeStatus, _clock?: Clock): Promise<void> { return ni(); }

/**
 * Dành cho scheduler (không có actor): APPROVED→OPEN khi opensAt<=now; OPEN→SCREENING khi applyDeadline<=now;
 * SCREENING→IN_PROGRESS khi workStartsAt<=now (nếu không có đơn SHORTLISTED nào thì hủy với lý do "Không có ứng viên vào vòng làm bài"?? KHÔNG: giữ SCREENING đến khi doanh nghiệp xử lý);
 * IN_PROGRESS→GRADING khi submitDeadline<=now, đồng thời SHORTLISTED→FORFEITED, đặt resultsDueAt = submitDeadline + settings "results.deadlineDays" ngày.
 * Idempotent: chạy lại không đổi gì thêm. Trả số bài toán đã chuyển.
 */
export async function runScheduledTransitions(_clock?: Clock): Promise<{ opened: number; screening: number; started: number; grading: number; forfeited: number }> { return ni(); }

/** Danh sách công khai: chỉ trạng thái OPEN trở đi (OPEN, SCREENING, IN_PROGRESS, GRADING, CLOSED hiển thị khi đã công bố; mặc định chỉ OPEN). Tìm tiếng Việt có/không dấu bằng f_unaccent + trigram. Phân trang cursor. Có cache Redis ("pub:") khi không đăng nhập. */
export async function listPublicChallenges(_filter: PublicFilter, _actor: Actor | null): Promise<Page<Record<string, unknown>>> { return ni(); }

/** Chi tiết công khai. Bài chưa OPEN chỉ chủ công ty và SCHOOL xem được; người khác NOT_FOUND. Kèm skills, criteria, câu hỏi công khai, số đơn. */
export async function getChallengeDetail(_actor: Actor | null, _id: string): Promise<Record<string, unknown>> { return ni(); }

export async function askQuestion(_actor: Actor, _challengeId: string, _question: string): Promise<{ id: string }> { return ni(); }
export async function answerQuestion(_actor: Actor, _questionId: string, _answer: string): Promise<void> { return ni(); }
export async function toggleBookmark(_actor: Actor, _challengeId: string): Promise<{ bookmarked: boolean }> { return ni(); }
