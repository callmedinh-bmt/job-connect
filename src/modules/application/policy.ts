import type { Actor } from "@/lib/session";
import type { ApplicationStatus, MemberRole } from "../common/enums";
import { AppError } from "../common/errors";

const CONTACT_VISIBLE_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
    "SHORTLISTED",
    "SUBMITTED",
    "GRADED",
    "INTERVIEW",
    "SELECTED",
    "NOT_SELECTED",
    "FORFEITED",
]);

/** Chỉ cho phép vai trò STUDENT có hồ sơ sinh viên; vai trò khác bị FORBIDDEN. */
export function assertStudentActor(actor: Actor): string {
    if (actor.role !== "STUDENT" || !actor.studentId) {
        throw new AppError("FORBIDDEN", "Chỉ sinh viên mới có quyền thực hiện thao tác này");
    }
    return actor.studentId;
}

/** Chỉ cho phép vai trò COMPANY ở tầng entry trước khi tra cứu tài nguyên. */
export function assertCompanyActor(actor: Actor): void {
    if (actor.role !== "COMPANY") {
        throw new AppError("FORBIDDEN", "Chỉ thành viên doanh nghiệp mới có quyền thực hiện thao tác này");
    }
}

/** Kiểm tra thành viên công ty sở hữu bài toán; người ngoài công ty → NOT_FOUND, thiếu quyền → FORBIDDEN. */
export function assertCompanyChallengeMember(
    actor: Actor,
    companyId: string,
    allowedRoles?: readonly MemberRole[],
): MemberRole {
    assertCompanyActor(actor);
    const membership = actor.memberships.find((m) => m.companyId === companyId);
    if (!membership) {
        throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    }
    if (allowedRoles && !allowedRoles.includes(membership.role)) {
        throw new AppError("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này");
    }
    return membership.role;
}

/** Kiểm tra quyền xem chi tiết đơn ứng tuyển; chặn IDOR và đơn đã purged phía doanh nghiệp. */
export function assertApplicationDetailAccess(
    actor: Actor,
    app: { studentId: string; purgedAt: Date | null },
    challengeCompanyId: string,
): "STUDENT" | "COMPANY" | "SCHOOL" {
    if (actor.role === "STUDENT") {
        if (!actor.studentId || app.studentId !== actor.studentId) {
            throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
        }
        return "STUDENT";
    }
    if (actor.role === "COMPANY") {
        const isMember = actor.memberships.some((m) => m.companyId === challengeCompanyId);
        if (!isMember || app.purgedAt !== null) {
            throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
        }
        return "COMPANY";
    }
    if (actor.role === "SCHOOL") {
        return "SCHOOL";
    }
    throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
}

/** Chỉ lộ email/số điện thoại sinh viên cho doanh nghiệp từ vòng SHORTLISTED trở đi. */
export function canSeeApplicantContact(app: { status: ApplicationStatus; shortlistedAt: Date | null }): boolean {
    return app.shortlistedAt !== null && CONTACT_VISIBLE_STATUSES.has(app.status);
}
