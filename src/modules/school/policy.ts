import { z } from "zod";
import type { Actor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";

const uuidSchema = z.string().uuid();

export function isUuid(id: string): boolean {
    return uuidSchema.safeParse(id).success;
}

export function assertUuidOrNotFound(id: string, message = "Không tìm thấy bản ghi"): void {
    if (!isUuid(id)) {
        throw new AppError("NOT_FOUND", message);
    }
}

/** Chỉ cho phép cán bộ nhà trường (SCHOOL); vai trò khác → FORBIDDEN. */
export function assertSchoolActor(actor: Actor): void {
    if (actor.role !== "SCHOOL") {
        throw new AppError("FORBIDDEN", "Chỉ cán bộ nhà trường mới có quyền thực hiện thao tác này");
    }
}

/** Sinh viên hoặc doanh nghiệp gửi báo cáo vi phạm; vai trò khác → FORBIDDEN. */
export function assertReporterActor(actor: Actor): void {
    if (actor.role !== "STUDENT" && actor.role !== "COMPANY") {
        throw new AppError("FORBIDDEN", "Chỉ sinh viên hoặc doanh nghiệp mới có quyền gửi báo cáo vi phạm");
    }
}

export function assertNotSelfTarget(actorId: string, targetUserId: string, message: string): void {
    if (actorId === targetUserId) {
        throw new AppError("VALIDATION", message);
    }
}
