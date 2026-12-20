import { z } from "zod";
import type { Actor } from "@/lib/session";
import type { MemberRole } from "@/modules/common/enums";
import { AppError } from "@/modules/common/errors";

const uuidSchema = z.string().uuid();

export function assertUuidOrNotFound(id: string, message = "Không tìm thấy bản ghi"): void {
    if (!uuidSchema.safeParse(id).success) {
        throw new AppError("NOT_FOUND", message);
    }
}

export function assertStudentActor(actor: Actor): string {
    if (actor.role !== "STUDENT" || !actor.studentId) {
        throw new AppError("FORBIDDEN", "Chỉ sinh viên mới có quyền thực hiện thao tác này");
    }
    return actor.studentId;
}

export function assertCompanyActor(actor: Actor): void {
    if (actor.role !== "COMPANY") {
        throw new AppError("FORBIDDEN", "Chỉ thành viên doanh nghiệp mới có quyền thực hiện thao tác này");
    }
}

/** Người ngoài công ty → NOT_FOUND (chống IDOR); sai vai trò thành viên → FORBIDDEN. */
export function assertCompanyChallengeMember(
    actor: Actor,
    companyId: string,
    allowedRoles?: readonly MemberRole[],
    notFoundMessage = "Không tìm thấy bài toán",
): MemberRole {
    assertCompanyActor(actor);
    const membership = actor.memberships.find((m) => m.companyId === companyId);
    if (!membership) {
        throw new AppError("NOT_FOUND", notFoundMessage);
    }
    if (allowedRoles && !allowedRoles.includes(membership.role)) {
        throw new AppError("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này");
    }
    return membership.role;
}

/**
 * Kiểm tra quyền xem giải thích điểm AI:
 * - STUDENT: chỉ xem của chính mình (khác studentId → NOT_FOUND).
 * - COMPANY: chỉ xem trong bài toán của công ty mình và ứng viên có đơn chưa purged (khác → NOT_FOUND).
 * - SCHOOL: được xem tất cả.
 */
export function assertMatchViewAccess(
    actor: Actor,
    targetStudentId: string,
    challengeCompanyId: string,
    hasActiveApplication: boolean,
): void {
    if (actor.role === "STUDENT") {
        if (!actor.studentId || actor.studentId !== targetStudentId) {
            throw new AppError("NOT_FOUND", "Không tìm thấy thông tin phù hợp");
        }
        return;
    }
    if (actor.role === "COMPANY") {
        const isMember = actor.memberships.some((m) => m.companyId === challengeCompanyId);
        if (!isMember || !hasActiveApplication) {
            throw new AppError("NOT_FOUND", "Không tìm thấy thông tin phù hợp");
        }
        return;
    }
    if (actor.role === "SCHOOL") {
        return;
    }
    throw new AppError("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này");
}

/** Kiểm tra quyền báo điểm chưa đúng (cùng phạm vi xem của STUDENT / COMPANY / SCHOOL). */
export function assertMatchFeedbackAccess(
    actor: Actor,
    targetStudentId: string,
    challengeCompanyId: string,
    hasActiveApplication: boolean,
): void {
    assertMatchViewAccess(actor, targetStudentId, challengeCompanyId, hasActiveApplication);
}
