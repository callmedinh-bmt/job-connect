import { and, eq, isNotNull, isNull, lt } from "drizzle-orm";
import { z } from "zod";
import { schema, type DbOrTx } from "@/lib/db";
import type { Actor } from "@/lib/session";
import type { ChallengeStatus } from "@/modules/common/enums";
import { AppError } from "@/modules/common/errors";

const uuidSchema = z.string().uuid();

export const PUBLIC_CHALLENGE_STATUSES: ReadonlySet<ChallengeStatus> = new Set([
    "OPEN",
    "SCREENING",
    "IN_PROGRESS",
    "GRADING",
    "CLOSED",
]);

export function assertUuidOrNotFound(id: string, message = "Không tìm thấy bài toán"): void {
    if (!uuidSchema.safeParse(id).success) {
        throw new AppError("NOT_FOUND", message);
    }
}

export function requireCompanyRole(actor: Actor): void {
    if (actor.role !== "COMPANY") {
        throw new AppError("FORBIDDEN", "Chỉ tài khoản doanh nghiệp mới có quyền thực hiện thao tác này");
    }
}

/** Trả companyId có quyền tạo/ghi (OWNER hoặc RECRUITER) cho createChallenge. */
export function requireCompanyWriter(actor: Actor): string {
    requireCompanyRole(actor);
    if (actor.memberships.length === 0) {
        throw new AppError("FORBIDDEN", "Tài khoản chưa thuộc doanh nghiệp nào");
    }
    const writable = actor.memberships.find((m) => m.role === "OWNER" || m.role === "RECRUITER");
    if (!writable) {
        throw new AppError("FORBIDDEN", "Vai trò người chấm không có quyền thực hiện thao tác này");
    }
    return writable.companyId;
}

/** Kiểm tra thành viên của công ty sở hữu bài toán; người công ty khác → NOT_FOUND để chống IDOR. */
export function requireChallengeCompanyMember(
    actor: Actor,
    companyId: string,
    opts: { writable?: boolean } = {},
): void {
    requireCompanyRole(actor);
    const membership = actor.memberships.find((m) => m.companyId === companyId);
    if (!membership) {
        throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    }
    if (opts.writable && membership.role !== "OWNER" && membership.role !== "RECRUITER") {
        throw new AppError("FORBIDDEN", "Vai trò người chấm không có quyền thực hiện thao tác này");
    }
}

export function requireSchoolStaff(actor: Actor): void {
    if (actor.role !== "SCHOOL") {
        throw new AppError("FORBIDDEN", "Chỉ cán bộ nhà trường mới có quyền thực hiện thao tác này");
    }
}

/** Công ty phải đã xác minh (VERIFIED) và không có bài toán GRADING quá resultsDueAt chưa công bố. */
export async function ensureCompanyEligible(dbOrTx: DbOrTx, companyId: string, now: Date): Promise<void> {
    const [company] = await dbOrTx
        .select({ status: schema.companies.status })
        .from(schema.companies)
        .where(eq(schema.companies.id, companyId))
        .limit(1);

    if (!company) {
        throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");
    }
    if (company.status !== "VERIFIED") {
        throw new AppError("FORBIDDEN", "Doanh nghiệp chưa được xác minh nên chưa thể tạo hoặc gửi duyệt bài toán");
    }

    const [overdue] = await dbOrTx
        .select({ id: schema.challenges.id })
        .from(schema.challenges)
        .where(
            and(
                eq(schema.challenges.companyId, companyId),
                eq(schema.challenges.status, "GRADING"),
                isNotNull(schema.challenges.resultsDueAt),
                lt(schema.challenges.resultsDueAt, now),
                isNull(schema.challenges.resultsPublishedAt),
            ),
        )
        .limit(1);

    if (overdue) {
        throw new AppError(
            "FORBIDDEN",
            "Doanh nghiệp đang có bài toán quá hạn công bố kết quả, vui lòng hoàn tất công bố trước khi tạo hoặc gửi duyệt bài mới",
        );
    }
}

export function canViewChallenge(
    actor: Actor | null,
    challenge: { status: ChallengeStatus; companyId: string },
): boolean {
    if (PUBLIC_CHALLENGE_STATUSES.has(challenge.status)) {
        return true;
    }
    if (!actor) return false;
    if (actor.role === "SCHOOL") return true;
    if (actor.role === "COMPANY") {
        return actor.memberships.some((m) => m.companyId === challenge.companyId);
    }
    return false;
}
