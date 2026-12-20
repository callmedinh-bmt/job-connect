import type { Actor } from "@/lib/session";
import { AppError } from "../common/errors";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertUuidOrNotFound(id: string, message = "Không tìm thấy lịch phỏng vấn"): void {
    if (!UUID_RE.test(id)) throw new AppError("NOT_FOUND", message);
}

export function assertStudentInterviewActor(actor: Actor): string {
    if (actor.role !== "STUDENT" || !actor.studentId) {
        throw new AppError("FORBIDDEN", "Chỉ sinh viên mới có quyền thực hiện thao tác này");
    }
    return actor.studentId;
}

export function assertCompanyInterviewActor(actor: Actor): void {
    if (actor.role !== "COMPANY") {
        throw new AppError("FORBIDDEN", "Chỉ doanh nghiệp mới có quyền thực hiện thao tác này");
    }
}

/** Kiểm tra quyền ghi lịch phỏng vấn (OWNER hoặc RECRUITER của công ty sở hữu bài toán). Người ngoài → NOT_FOUND. */
export function assertCompanyInterviewWriter(actor: Actor, companyId: string): void {
    assertCompanyInterviewActor(actor);
    const member = actor.memberships.find((m) => m.companyId === companyId);
    if (!member) {
        throw new AppError("NOT_FOUND", "Không tìm thấy dữ liệu phỏng vấn");
    }
    if (member.role !== "OWNER" && member.role !== "RECRUITER") {
        throw new AppError("FORBIDDEN", "Chỉ chủ doanh nghiệp hoặc nhân sự tuyển dụng mới có quyền quản lý lịch phỏng vấn");
    }
}

/** Xác định companyId hợp lệ khi thành viên doanh nghiệp xem danh sách lịch phỏng vấn. */
export function resolveCompanyIdForInterviews(actor: Actor, requestedCompanyId?: string): string {
    assertCompanyInterviewActor(actor);
    if (requestedCompanyId) {
        const found = actor.memberships.find((m) => m.companyId === requestedCompanyId);
        if (!found) throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");
        return found.companyId;
    }
    const primary = actor.memberships[0];
    if (!primary) throw new AppError("FORBIDDEN", "Tài khoản chưa thuộc doanh nghiệp nào");
    return primary.companyId;
}
