import { z } from "zod";
import type { Actor } from "@/lib/session";
import { AppError } from "../common/errors";

const uuidSchema = z.string().uuid();

export function assertUuidOrNotFound(id: string, message = "Không tìm thấy dữ liệu"): void {
    if (!uuidSchema.safeParse(id).success) {
        throw new AppError("NOT_FOUND", message);
    }
}

/** Chỉ cho phép vai trò STUDENT; trả về studentId (hoặc null nếu chưa tạo hồ sơ). */
export function assertStudentRole(actor: Actor): string | null {
    if (actor.role !== "STUDENT") {
        throw new AppError("FORBIDDEN", "Chỉ sinh viên mới có quyền thực hiện thao tác này");
    }
    return actor.studentId;
}

/** Yêu cầu STUDENT đã có studentId; nếu thiếu ném NOT_FOUND. */
export function requireStudentId(actor: Actor): string {
    const sid = assertStudentRole(actor);
    if (!sid) {
        throw new AppError("NOT_FOUND", "Không tìm thấy hồ sơ sinh viên");
    }
    return sid;
}

/** Kiểm tra quyền sở hữu bản ghi con của hồ sơ sinh viên; người khác → NOT_FOUND (chống IDOR). */
export function assertStudentOwnership(ownerStudentId: string, actorStudentId: string, message = "Không tìm thấy dữ liệu"): void {
    if (ownerStudentId !== actorStudentId) {
        throw new AppError("NOT_FOUND", message);
    }
}
