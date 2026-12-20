import type { Actor } from "@/lib/session";
import type { ChallengeStatus } from "../common/enums";
import { AppError } from "../common/errors";

/** Chỉ sinh viên có hồ sơ mới được nộp bài; vai trò khác → FORBIDDEN. */
export function assertSubmissionActor(actor: Actor): string {
    if (actor.role !== "STUDENT" || !actor.studentId) {
        throw new AppError("FORBIDDEN", "Chỉ sinh viên mới có thể nộp bài");
    }
    return actor.studentId;
}

/**
 * Kiểm tra quyền xem danh sách phiên bản bài nộp:
 * - STUDENT: chỉ chủ đơn, xem mọi lúc.
 * - COMPANY: thành viên công ty của bài toán, chỉ xem khi challenge GRADING hoặc CLOSED (trước đó FORBIDDEN).
 * - SCHOOL: được xem để giám sát.
 * - Người ngoài → NOT_FOUND (chống IDOR).
 */
export function assertSubmissionViewAccess(
    actor: Actor,
    app: { studentId: string },
    challenge: { companyId: string; status: ChallengeStatus },
): void {
    if (actor.role === "STUDENT") {
        if (!actor.studentId || app.studentId !== actor.studentId) {
            throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
        }
        return;
    }
    if (actor.role === "COMPANY") {
        const isMember = actor.memberships.some((m) => m.companyId === challenge.companyId);
        if (!isMember) {
            throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
        }
        if (challenge.status !== "GRADING" && challenge.status !== "CLOSED") {
            throw new AppError("FORBIDDEN", "Chỉ được xem bài nộp khi bài toán ở giai đoạn chấm điểm hoặc đã kết thúc");
        }
        return;
    }
    if (actor.role === "SCHOOL") {
        return;
    }
    throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
}
