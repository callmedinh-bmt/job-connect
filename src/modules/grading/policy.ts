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

export function isUuid(id: string): boolean {
    return uuidSchema.safeParse(id).success;
}

/** Chỉ cho phép vai trò COMPANY ở tầng entry; vai trò khác → FORBIDDEN. */
export function assertCompanyActor(actor: Actor): void {
    if (actor.role !== "COMPANY") {
        throw new AppError("FORBIDDEN", "Chỉ thành viên doanh nghiệp mới có quyền thực hiện thao tác này");
    }
}

/** Chỉ cho phép vai trò STUDENT có hồ sơ sinh viên; vai trò khác → FORBIDDEN. */
export function assertStudentActor(actor: Actor): string {
    if (actor.role !== "STUDENT" || !actor.studentId) {
        throw new AppError("FORBIDDEN", "Chỉ sinh viên mới có quyền thực hiện thao tác này");
    }
    return actor.studentId;
}

/** Chỉ cho phép vai trò SCHOOL; vai trò khác → FORBIDDEN. */
export function assertSchoolActor(actor: Actor): void {
    if (actor.role !== "SCHOOL") {
        throw new AppError("FORBIDDEN", "Chỉ cán bộ nhà trường mới có quyền thực hiện thao tác này");
    }
}

/**
 * Kiểm tra actor thuộc công ty sở hữu tài nguyên.
 * Người ngoài công ty → NOT_FOUND (chống IDOR); sai vai trò thành viên → FORBIDDEN.
 */
export function assertCompanyMember(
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
