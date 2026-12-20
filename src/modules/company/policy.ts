import { z } from "zod";
import type { Actor } from "@/lib/session";
import type { MemberRole } from "../common/enums";
import { AppError } from "../common/errors";

const uuidSchema = z.string().uuid();

export function isUuid(value: string): boolean {
    return uuidSchema.safeParse(value).success;
}

export function assertUuidOrNotFound(id: string, message = "Không tìm thấy doanh nghiệp"): void {
    if (!isUuid(id)) {
        throw new AppError("NOT_FOUND", message);
    }
}

export function assertCompanyActor(actor: Actor): void {
    if (actor.role !== "COMPANY") {
        throw new AppError("FORBIDDEN", "Chỉ tài khoản doanh nghiệp mới có quyền thực hiện thao tác này");
    }
}

/** Xác định companyId từ actor hoặc tham số truyền vào; người ngoài → NOT_FOUND, sai vai trò → FORBIDDEN. */
export function resolveCompanyAccess(
    actor: Actor,
    companyId?: string,
    allowedRoles?: readonly MemberRole[],
): { companyId: string; role: MemberRole } {
    assertCompanyActor(actor);
    const targetCompanyId = companyId ?? actor.memberships[0]?.companyId;
    if (!targetCompanyId) {
        throw new AppError("FORBIDDEN", "Tài khoản chưa thuộc doanh nghiệp nào");
    }
    if (companyId) {
        assertUuidOrNotFound(companyId);
    }
    const membership = actor.memberships.find((m) => m.companyId === targetCompanyId);
    if (!membership) {
        throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");
    }
    if (allowedRoles && !allowedRoles.includes(membership.role)) {
        throw new AppError("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này");
    }
    return { companyId: targetCompanyId, role: membership.role };
}
