import type { Actor } from "@/lib/session";
import type { Clock, Page } from "../common/types";
import type { ApplicantFilter, ApplyInput } from "./dto";

const ni = (): never => { throw new Error("not implemented"); };

/**
 * ===== Quy tắc =====
 * apply (STUDENT): hồ sơ phải được nhà trường xác minh (verifiedAt) và completeness >= settings "profile.minCompleteness" (80);
 *   bài toán phải OPEN và now < applyDeadline; nếu bài bật gpaFilterEnabled thì GPA >= minGpa (FORBIDDEN nêu rõ lý do);
 *   mỗi sinh viên một đơn mỗi bài toán (unique → CONFLICT "Bạn đã ứng tuyển bài toán này").
 *   Chụp profileSnapshot (không gồm họ tên của người khác, chỉ dữ liệu hồ sơ của chính sinh viên), sao chép CV sang cvCopyKey phía doanh nghiệp,
 *   ghi consents (DATA_PROCESSING, IP_TERMS với ipTermsVersion của bài, RETAIN_PROFILE true/false) với termsVersion và thời điểm,
 *   status APPLIED + lịch sử, thông báo thành viên công ty, xếp job match.compute (snapshot). Trả { applicationId }.
 * withdraw (STUDENT chủ đơn): chỉ APPLIED|SHORTLISTED → WITHDRAWN; trả suất ngay lập tức. Đơn người khác → NOT_FOUND.
 * shortlist (COMPANY OWNER|RECRUITER): chỉ khi challenge OPEN hoặc SCREENING; KHÓA dòng challenge (SELECT FOR UPDATE), đếm các đơn đang giữ suất
 *   (shortlistedAt != null và status != WITHDRAWN); nếu đếm + số chọn > candidateSlots → QUOTA_EXCEEDED và KHÔNG đổi gì (all-or-nothing).
 *   Hai yêu cầu chạy cùng lúc không bao giờ vượt số suất. Chỉ chuyển đơn APPLIED (đơn không ở APPLIED → INVALID_TRANSITION, cả lô rollback).
 * reject (COMPANY): APPLIED → REJECTED; lý do bắt buộc, tối thiểu 10 ký tự và KHÔNG được chỉ là "điểm AI thấp" (VALIDATION). Lưu retentionExpiresAt = now + RETENTION_DAYS (nếu retainConsent=false).
 * Dữ liệu trả cho doanh nghiệp không bao giờ gồm đơn đã purged (purgedAt != null) và không gồm email/số điện thoại sinh viên khi chưa SHORTLISTED.
 */
export async function apply(_actor: Actor, _challengeId: string, _input: ApplyInput, _clock?: Clock): Promise<{ applicationId: string }> { return ni(); }
export async function withdraw(_actor: Actor, _applicationId: string): Promise<void> { return ni(); }
export async function shortlist(_actor: Actor, _challengeId: string, _applicationIds: string[], _clock?: Clock): Promise<{ shortlisted: number; slotsLeft: number }> { return ni(); }
export async function rejectApplications(_actor: Actor, _challengeId: string, _applicationIds: string[], _reason: string): Promise<{ rejected: number }> { return ni(); }

/** Số suất còn lại = candidateSlots − số đơn đang giữ suất. */
export async function getSlotsLeft(_challengeId: string): Promise<number> { return ni(); }

/** Doanh nghiệp xem ứng viên của bài mình (thành viên công ty, mọi vai trò). Người ngoài công ty → NOT_FOUND. Hỗ trợ lọc/sắp xếp theo ApplicantFilter, phân trang cursor. */
export async function listApplicants(_actor: Actor, _challengeId: string, _filter: ApplicantFilter): Promise<Page<Record<string, unknown>>> { return ni(); }

export async function listStudentApplications(_actor: Actor): Promise<Record<string, unknown>[]> { return ni(); }
export async function getApplicationDetail(_actor: Actor, _applicationId: string): Promise<Record<string, unknown>> { return ni(); }

/**
 * Xóa dữ liệu hết hạn lưu (quy tắc 16, worker gọi). Với đơn có retentionExpiresAt <= now, purgedAt null, retainConsent=false,
 * status không phải SELECTED: đặt profileSnapshot=null, xóa file cvCopyKey khỏi storage và đặt null, xóa match_scores của đơn, đặt purgedAt.
 * Hồ sơ gốc của sinh viên không bị đụng. Idempotent. Trả số đơn đã xóa.
 */
export async function purgeExpired(_clock?: Clock): Promise<{ purged: number }> { return ni(); }
