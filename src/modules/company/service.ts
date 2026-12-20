import { and, asc, desc, eq, inArray, isNotNull, lte, or, sql } from "drizzle-orm";
import type { ZodError } from "zod";
import { db, schema } from "@/lib/db";
import { newId } from "@/lib/ids";
import { moduleLogger } from "@/lib/logger";
import type { Actor } from "@/lib/session";
import { PUBLIC_CHALLENGE_STATUSES } from "../challenge/policy";
import type { MemberRole } from "../common/enums";
import { AppError } from "../common/errors";
import { audit, invalidatePublicCache, lockById, notify, withTx } from "../common/tx";
import {
    inviteMemberSchema,
    requestVerificationSchema,
    updateCompanySchema,
    updateMemberRoleSchema,
    type InviteMemberInput,
    type RequestVerificationInput,
    type UpdateCompanyInput,
} from "./dto";
import { assertUuidOrNotFound, isUuid, resolveCompanyAccess } from "./policy";

const log = moduleLogger("company");

function zodFields(err: ZodError): Record<string, string> {
    const out: Record<string, string> = {};
    for (const i of err.issues) out[i.path.join(".") || "_"] ??= i.message;
    return out;
}

async function computePublicStats(companyId: string, now = new Date()) {
    const duePassedCond = or(
        and(eq(schema.challenges.status, "CLOSED"), isNotNull(schema.challenges.resultsPublishedAt), isNotNull(schema.challenges.resultsDueAt)),
        and(
            inArray(schema.challenges.status, ["GRADING", "CLOSED"]),
            isNotNull(schema.challenges.resultsDueAt),
            lte(schema.challenges.resultsDueAt, now),
        ),
    );

    const [dueRow, onTimeRow, hiredRow, openRow] = await Promise.all([
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(schema.challenges)
            .where(and(eq(schema.challenges.companyId, companyId), duePassedCond)),
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(schema.challenges)
            .where(
                and(
                    eq(schema.challenges.companyId, companyId),
                    eq(schema.challenges.status, "CLOSED"),
                    isNotNull(schema.challenges.resultsDueAt),
                    isNotNull(schema.challenges.resultsPublishedAt),
                    sql`${schema.challenges.resultsPublishedAt} <= ${schema.challenges.resultsDueAt}`,
                ),
            ),
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(schema.applications)
            .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
            .where(and(eq(schema.challenges.companyId, companyId), eq(schema.applications.status, "SELECTED"))),
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(schema.challenges)
            .where(and(eq(schema.challenges.companyId, companyId), eq(schema.challenges.status, "OPEN"))),
    ]);

    const duePassedCount = dueRow[0]?.count ?? 0;
    const onTimeCount = onTimeRow[0]?.count ?? 0;
    const hiredStudentsCount = hiredRow[0]?.count ?? 0;
    const openChallengesCount = openRow[0]?.count ?? 0;
    const onTimeResultRate = duePassedCount > 0 ? Number((onTimeCount / duePassedCount).toFixed(4)) : null;

    return {
        onTimeResultRate,
        onTimeCount,
        duePassedCount,
        hiredStudentsCount,
        openChallengesCount,
    };
}

/** Hồ sơ công khai của doanh nghiệp theo slug hoặc id (tuyệt đối không lộ mã số thuế / giấy phép). */
export async function getCompanyPublicProfile(slugOrId: string) {
    const trimmed = slugOrId.trim();
    if (!trimmed) throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");

    const where = isUuid(trimmed) ? eq(schema.companies.id, trimmed) : eq(schema.companies.slug, trimmed);
    const [company] = await db
        .select({
            id: schema.companies.id,
            name: schema.companies.name,
            slug: schema.companies.slug,
            description: schema.companies.description,
            industry: schema.companies.industry,
            size: schema.companies.size,
            address: schema.companies.address,
            website: schema.companies.website,
            logoUrl: schema.companies.logoUrl,
            status: schema.companies.status,
            verifiedAt: schema.companies.verifiedAt,
            createdAt: schema.companies.createdAt,
        })
        .from(schema.companies)
        .where(where)
        .limit(1);

    if (!company) throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");

    const publicStatuses = [...PUBLIC_CHALLENGE_STATUSES];
    const [stats, challenges] = await Promise.all([
        computePublicStats(company.id),
        db
            .select({
                id: schema.challenges.id,
                title: schema.challenges.title,
                summary: schema.challenges.summary,
                field: schema.challenges.field,
                workMode: schema.challenges.workMode,
                status: schema.challenges.status,
                positions: schema.challenges.positions,
                candidateSlots: schema.challenges.candidateSlots,
                applyDeadline: schema.challenges.applyDeadline,
                createdAt: schema.challenges.createdAt,
            })
            .from(schema.challenges)
            .where(and(eq(schema.challenges.companyId, company.id), inArray(schema.challenges.status, publicStatuses)))
            .orderBy(desc(schema.challenges.createdAt))
            .limit(20),
    ]);

    return { company, stats, challenges };
}

/**
 * Đọc hồ sơ doanh nghiệp:
 * - Nếu truyền slug/id công khai (hoặc actor là null / người ngoài) → trả hồ sơ công khai (không lộ taxCode/giấy phép).
 * - Nếu là thành viên doanh nghiệp xem chính công ty mình → trả kèm taxCode, representative và trạng thái xác minh gần nhất.
 */
export async function getCompanyProfile(actorOrSlugOrId: Actor | string | null, slugOrId?: string) {
    if (typeof actorOrSlugOrId === "string") {
        return getCompanyPublicProfile(actorOrSlugOrId);
    }
    if (!actorOrSlugOrId) {
        if (!slugOrId) throw new AppError("UNAUTHENTICATED", "Bạn cần đăng nhập");
        return getCompanyPublicProfile(slugOrId);
    }
    if (slugOrId) {
        const publicView = await getCompanyPublicProfile(slugOrId);
        const isMember =
            actorOrSlugOrId.role === "COMPANY" &&
            actorOrSlugOrId.memberships.some((m) => m.companyId === publicView.company.id);
        if (!isMember) return publicView;
        return getMyCompanyProfile(actorOrSlugOrId, publicView.company.id);
    }
    return getMyCompanyProfile(actorOrSlugOrId);
}

/** Đọc hồ sơ nội bộ của công ty mà actor là thành viên. */
export async function getMyCompanyProfile(actor: Actor, companyId?: string) {
    const { companyId: targetId, role } = resolveCompanyAccess(actor, companyId);
    const [company] = await db
        .select()
        .from(schema.companies)
        .where(eq(schema.companies.id, targetId))
        .limit(1);
    if (!company) throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");

    const [stats, latestVerifications] = await Promise.all([
        computePublicStats(targetId),
        db
            .select({
                id: schema.companyVerifications.id,
                status: schema.companyVerifications.status,
                licenseFileName: schema.companyVerifications.licenseFileName,
                note: schema.companyVerifications.note,
                reviewedAt: schema.companyVerifications.reviewedAt,
                createdAt: schema.companyVerifications.createdAt,
            })
            .from(schema.companyVerifications)
            .where(eq(schema.companyVerifications.companyId, targetId))
            .orderBy(desc(schema.companyVerifications.createdAt))
            .limit(5),
    ]);

    return {
        company,
        memberRole: role,
        stats,
        verifications: latestVerifications,
    };
}

/** Cập nhật hồ sơ doanh nghiệp (chỉ OWNER). */
export async function updateCompany(actor: Actor, input: UpdateCompanyInput, companyId?: string) {
    const { companyId: targetId } = resolveCompanyAccess(actor, companyId, ["OWNER"]);
    const parsed = updateCompanySchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Thông tin doanh nghiệp không hợp lệ", zodFields(parsed.error));
    }
    const d = parsed.data;
    const now = new Date();

    const updated = await withTx(async (tx, after) => {
        const company = await lockById(tx, schema.companies, targetId);
        if (!company) throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");

        const [row] = await tx
            .update(schema.companies)
            .set({
                ...(d.name !== undefined ? { name: d.name } : {}),
                ...(d.description !== undefined ? { description: d.description } : {}),
                ...(d.industry !== undefined ? { industry: d.industry } : {}),
                ...(d.size !== undefined ? { size: d.size } : {}),
                ...(d.address !== undefined ? { address: d.address } : {}),
                ...(d.website !== undefined ? { website: d.website } : {}),
                ...(d.logoUrl !== undefined ? { logoUrl: d.logoUrl } : {}),
                ...(d.taxCode !== undefined ? { taxCode: d.taxCode } : {}),
                ...(d.representative !== undefined ? { representative: d.representative } : {}),
                updatedAt: now,
            })
            .where(eq(schema.companies.id, targetId))
            .returning();

        await audit(tx, {
            actorId: actor.id,
            action: "company.update",
            entityType: "company",
            entityId: targetId,
            after: { name: row!.name, industry: row!.industry },
            requestId: actor.requestId,
        });
        after.push(() => invalidatePublicCache());
        return row!;
    });

    log.info({ companyId: targetId }, "company updated");
    return updated;
}

/** Gửi yêu cầu xác minh doanh nghiệp (OWNER; gắn tệp giấy phép -> company_verifications PENDING). */
export async function requestVerification(actor: Actor, input: RequestVerificationInput, companyId?: string) {
    const { companyId: targetId } = resolveCompanyAccess(actor, companyId, ["OWNER"]);
    const parsed = requestVerificationSchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Hồ sơ xác minh không hợp lệ", zodFields(parsed.error));
    }
    const d = parsed.data;
    const now = new Date();

    const verification = await withTx(async (tx, after) => {
        const company = await lockById(tx, schema.companies, targetId);
        if (!company) throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");

        if (d.taxCode !== undefined || d.representative !== undefined) {
            await tx
                .update(schema.companies)
                .set({
                    ...(d.taxCode !== undefined ? { taxCode: d.taxCode } : {}),
                    ...(d.representative !== undefined ? { representative: d.representative } : {}),
                    updatedAt: now,
                })
                .where(eq(schema.companies.id, targetId));
        }

        let verRow: typeof schema.companyVerifications.$inferSelect;
        if (d.verificationId) {
            const existing = await lockById(tx, schema.companyVerifications, d.verificationId);
            if (!existing || existing.companyId !== targetId) {
                throw new AppError("NOT_FOUND", "Không tìm thấy hồ sơ giấy phép đã tải lên");
            }
            const [updated] = await tx
                .update(schema.companyVerifications)
                .set({
                    status: "PENDING",
                    note: d.note ?? existing.note,
                    updatedAt: now,
                })
                .where(eq(schema.companyVerifications.id, d.verificationId))
                .returning();
            verRow = updated!;
        } else {
            const [inserted] = await tx
                .insert(schema.companyVerifications)
                .values({
                    id: newId(),
                    companyId: targetId,
                    status: "PENDING",
                    licenseFileKey: d.licenseFileKey!,
                    licenseFileName: d.licenseFileName!,
                    note: d.note ?? null,
                    createdAt: now,
                    updatedAt: now,
                })
                .returning();
            verRow = inserted!;
        }

        await audit(tx, {
            actorId: actor.id,
            action: "company.request_verification",
            entityType: "company_verification",
            entityId: verRow.id,
            after: { companyId: targetId, status: "PENDING" },
            requestId: actor.requestId,
        });

        const schoolUsers = await tx
            .select({ id: schema.users.id })
            .from(schema.users)
            .where(and(eq(schema.users.role, "SCHOOL"), eq(schema.users.status, "ACTIVE")));
        for (const u of schoolUsers) {
            await notify(tx, after, {
                userId: u.id,
                type: "COMPANY_VERIFICATION",
                title: "Yêu cầu xác minh doanh nghiệp mới",
                body: `Doanh nghiệp "${company.name}" vừa gửi hồ sơ xác minh.`,
                link: "/school/companies",
                dedupeKey: `company-ver-req:${verRow.id}:${u.id}`,
            });
        }

        return verRow;
    });

    log.info({ companyId: targetId, verificationId: verification.id }, "company verification requested");
    return verification;
}

export async function listMembers(actor: Actor, companyId?: string) {
    const { companyId: targetId } = resolveCompanyAccess(actor, companyId);
    return db
        .select({
            id: schema.companyMembers.id,
            userId: schema.companyMembers.userId,
            name: schema.users.name,
            email: schema.users.email,
            role: schema.companyMembers.role,
            status: schema.users.status,
            createdAt: schema.companyMembers.createdAt,
        })
        .from(schema.companyMembers)
        .innerJoin(schema.users, eq(schema.companyMembers.userId, schema.users.id))
        .where(eq(schema.companyMembers.companyId, targetId))
        .orderBy(asc(schema.companyMembers.createdAt));
}

/** Mời/thêm thành viên bằng email đã tồn tại với role COMPANY (nếu chưa có → VALIDATION). Chỉ OWNER. */
export async function inviteMember(actor: Actor, input: InviteMemberInput, companyId?: string) {
    const { companyId: targetId } = resolveCompanyAccess(actor, companyId, ["OWNER"]);
    const parsed = inviteMemberSchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Thông tin thành viên không hợp lệ", zodFields(parsed.error));
    }
    const email = parsed.data.email.toLowerCase();
    const role = parsed.data.role;

    const [targetUser] = await db
        .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.users.role, status: schema.users.status })
        .from(schema.users)
        .where(eq(schema.users.email, email))
        .limit(1);

    if (!targetUser || targetUser.role !== "COMPANY") {
        throw new AppError("VALIDATION", "Email chưa có tài khoản doanh nghiệp (COMPANY) trong hệ thống", {
            email: "Tài khoản không tồn tại hoặc không thuộc vai trò doanh nghiệp",
        });
    }
    if (targetUser.status === "LOCKED") {
        throw new AppError("VALIDATION", "Tài khoản này hiện đang bị khóa", { email: "Tài khoản bị khóa" });
    }

    const member = await withTx(async (tx, after) => {
        const company = await lockById(tx, schema.companies, targetId);
        if (!company) throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");

        const [existing] = await tx
            .select({ id: schema.companyMembers.id })
            .from(schema.companyMembers)
            .where(and(eq(schema.companyMembers.companyId, targetId), eq(schema.companyMembers.userId, targetUser.id)))
            .limit(1);
        if (existing) {
            throw new AppError("CONFLICT", "Người dùng này đã là thành viên của doanh nghiệp");
        }

        const memberId = newId();
        const [inserted] = await tx
            .insert(schema.companyMembers)
            .values({
                id: memberId,
                companyId: targetId,
                userId: targetUser.id,
                role,
            })
            .returning();

        await audit(tx, {
            actorId: actor.id,
            action: "company.invite_member",
            entityType: "company_member",
            entityId: memberId,
            after: { companyId: targetId, userId: targetUser.id, role },
            requestId: actor.requestId,
        });

        await notify(tx, after, {
            userId: targetUser.id,
            type: "SYSTEM",
            title: `Bạn được thêm vào ${company.name}`,
            body: `Bạn đã được gán vai trò ${role} tại doanh nghiệp ${company.name}.`,
            link: "/company",
            dedupeKey: `member-added:${targetId}:${targetUser.id}:${memberId}`,
        });

        return {
            id: inserted!.id,
            userId: targetUser.id,
            name: targetUser.name,
            email: targetUser.email,
            role: inserted!.role,
            createdAt: inserted!.createdAt,
        };
    });

    return member;
}

/** Đổi vai trò thành viên trong công ty (chỉ OWNER; không hạ quyền OWNER cuối cùng). */
export async function updateMemberRole(actor: Actor, targetUserId: string, newRole: MemberRole, companyId?: string) {
    const { companyId: targetId } = resolveCompanyAccess(actor, companyId, ["OWNER"]);
    assertUuidOrNotFound(targetUserId, "Không tìm thấy thành viên");
    const parsed = updateMemberRoleSchema.safeParse({ userId: targetUserId, role: newRole });
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Vai trò thành viên không hợp lệ", zodFields(parsed.error));
    }

    return withTx(async (tx) => {
        await lockById(tx, schema.companies, targetId);
        const members = await tx
            .select()
            .from(schema.companyMembers)
            .where(eq(schema.companyMembers.companyId, targetId))
            .orderBy(asc(schema.companyMembers.id))
            .for("update");

        const target = members.find((m) => m.userId === targetUserId || m.id === targetUserId);
        if (!target) throw new AppError("NOT_FOUND", "Không tìm thấy thành viên trong doanh nghiệp");

        if (target.role === "OWNER" && parsed.data.role !== "OWNER") {
            const ownersCount = members.filter((m) => m.role === "OWNER").length;
            if (ownersCount <= 1) {
                throw new AppError("CONFLICT", "Không thể hạ quyền chủ sở hữu cuối cùng của doanh nghiệp");
            }
        }

        const [updated] = await tx
            .update(schema.companyMembers)
            .set({ role: parsed.data.role, updatedAt: new Date() })
            .where(eq(schema.companyMembers.id, target.id))
            .returning();

        await audit(tx, {
            actorId: actor.id,
            action: "company.update_member_role",
            entityType: "company_member",
            entityId: target.id,
            before: { role: target.role },
            after: { role: parsed.data.role },
            requestId: actor.requestId,
        });

        return updated!;
    });
}

/** Xóa thành viên khỏi công ty (chỉ OWNER; không xóa OWNER cuối cùng). */
export async function removeMember(actor: Actor, targetUserId: string, companyId?: string): Promise<{ deleted: true }> {
    const { companyId: targetId } = resolveCompanyAccess(actor, companyId, ["OWNER"]);
    assertUuidOrNotFound(targetUserId, "Không tìm thấy thành viên");

    await withTx(async (tx) => {
        await lockById(tx, schema.companies, targetId);
        const members = await tx
            .select()
            .from(schema.companyMembers)
            .where(eq(schema.companyMembers.companyId, targetId))
            .orderBy(asc(schema.companyMembers.id))
            .for("update");

        const target = members.find((m) => m.userId === targetUserId || m.id === targetUserId);
        if (!target) throw new AppError("NOT_FOUND", "Không tìm thấy thành viên trong doanh nghiệp");

        if (target.role === "OWNER") {
            const ownersCount = members.filter((m) => m.role === "OWNER").length;
            if (ownersCount <= 1) {
                throw new AppError("CONFLICT", "Không thể xóa chủ sở hữu cuối cùng của doanh nghiệp");
            }
        }

        await tx.delete(schema.companyMembers).where(eq(schema.companyMembers.id, target.id));
        await audit(tx, {
            actorId: actor.id,
            action: "company.remove_member",
            entityType: "company_member",
            entityId: target.id,
            before: { userId: target.userId, role: target.role },
            requestId: actor.requestId,
        });
    });

    return { deleted: true };
}
