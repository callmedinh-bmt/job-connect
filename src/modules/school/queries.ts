import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { moduleLogger } from "@/lib/logger";
import { getQueue } from "@/lib/queue";
import type { Actor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import { getSetting, SETTING_DEFAULTS, type SettingKey } from "@/modules/common/settings";
import type { Clock, Page } from "@/modules/common/types";
import {
    activeChallengeFilterSchema,
    aiDistributionFilterSchema,
    appealFilterSchema,
    auditLogFilterSchema,
    companyFilterSchema,
    matchFeedbackFilterSchema,
    paginationOnlySchema,
    skillFilterSchema,
    staffFilterSchema,
    studentFilterSchema,
    violationReportFilterSchema,
    type ActiveChallengeFilter,
    type AiDistributionFilter,
    type AppealFilter,
    type AuditLogFilter,
    type CompanyFilter,
    type MatchFeedbackFilter,
    type PaginationFilter,
    type SkillFilter,
    type StaffFilter,
    type StudentFilter,
    type ViolationReportFilter,
} from "./dto";
import { assertSchoolActor, assertUuidOrNotFound, isUuid } from "./policy";

const log = moduleLogger("school:queries");

interface TimeCursor {
    t: string;
    id: string;
}

function escapeLike(value: string): string {
    return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function encodeCursor(c: TimeCursor): string {
    return Buffer.from(JSON.stringify(c), "utf8").toString("base64url");
}

function decodeCursor(raw: string): TimeCursor {
    try {
        const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<TimeCursor>;
        if (!parsed || typeof parsed.t !== "string" || typeof parsed.id !== "string" || !isUuid(parsed.id)) {
            throw new Error("invalid");
        }
        const dt = new Date(parsed.t);
        if (Number.isNaN(dt.getTime())) throw new Error("invalid date");
        return { t: parsed.t, id: parsed.id };
    } catch {
        throw new AppError("VALIDATION", "Con trỏ phân trang không hợp lệ");
    }
}

function descTimeCursorCondition(colCreated: Parameters<typeof eq>[0], colId: Parameters<typeof eq>[0], cursor: TimeCursor): SQL {
    const dt = new Date(cursor.t);
    return or(lt(colCreated, dt), and(eq(colCreated, dt), sql`${colId} < ${cursor.id}::uuid`))!;
}

function paginateRows<T extends { id: string; createdAt: Date }>(rows: T[], limit: number): Page<T> {
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items[items.length - 1];
    return {
        items,
        nextCursor: hasMore && last ? encodeCursor({ t: last.createdAt.toISOString(), id: last.id }) : null,
    };
}

function parseOrThrow<T>(parsed: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } }): T {
    if (!parsed.success) {
        throw new AppError("VALIDATION", parsed.error.issues[0]?.message ?? "Tham số truy vấn không hợp lệ");
    }
    return parsed.data;
}

/** Danh sách doanh nghiệp (lọc trạng thái, tìm tên có/không dấu, cursor). */
export async function listCompanies(actor: Actor, input: Partial<CompanyFilter> = {}): Promise<Page<Record<string, unknown>>> {
    assertSchoolActor(actor);
    const filter = parseOrThrow(companyFilterSchema.safeParse(input));
    const conds: SQL[] = [];

    if (filter.status) conds.push(eq(schema.companies.status, filter.status));
    if (filter.q) {
        const pattern = `%${escapeLike(filter.q)}%`;
        conds.push(sql`(
            f_unaccent(lower(${schema.companies.name})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
            OR similarity(f_unaccent(lower(${schema.companies.name})), f_unaccent(lower(${filter.q}))) > 0.3
            OR COALESCE(${schema.companies.taxCode}, '') ILIKE ${pattern} ESCAPE '\\'
        )`);
    }
    if (filter.cursor) {
        conds.push(descTimeCursorCondition(schema.companies.createdAt, schema.companies.id, decodeCursor(filter.cursor)));
    }

    const rows = await db
        .select({
            id: schema.companies.id,
            name: schema.companies.name,
            slug: schema.companies.slug,
            taxCode: schema.companies.taxCode,
            industry: schema.companies.industry,
            size: schema.companies.size,
            address: schema.companies.address,
            website: schema.companies.website,
            representative: schema.companies.representative,
            status: schema.companies.status,
            verifiedAt: schema.companies.verifiedAt,
            createdAt: schema.companies.createdAt,
            updatedAt: schema.companies.updatedAt,
        })
        .from(schema.companies)
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(desc(schema.companies.createdAt), desc(schema.companies.id))
        .limit(filter.limit + 1);

    return paginateRows(rows, filter.limit);
}

/** Chi tiết doanh nghiệp kèm lịch sử xác minh và danh sách thành viên. */
export async function getCompanyDetail(actor: Actor, companyId: string) {
    assertSchoolActor(actor);
    assertUuidOrNotFound(companyId, "Không tìm thấy doanh nghiệp");

    const [companyRows, verifications, members, challengeCountRows] = await Promise.all([
        db.select().from(schema.companies).where(eq(schema.companies.id, companyId)).limit(1),
        db
            .select({
                id: schema.companyVerifications.id,
                status: schema.companyVerifications.status,
                licenseFileKey: schema.companyVerifications.licenseFileKey,
                licenseFileName: schema.companyVerifications.licenseFileName,
                note: schema.companyVerifications.note,
                reviewedBy: schema.companyVerifications.reviewedBy,
                reviewedAt: schema.companyVerifications.reviewedAt,
                details: schema.companyVerifications.details,
                createdAt: schema.companyVerifications.createdAt,
            })
            .from(schema.companyVerifications)
            .where(eq(schema.companyVerifications.companyId, companyId))
            .orderBy(desc(schema.companyVerifications.createdAt)),
        db
            .select({
                userId: schema.companyMembers.userId,
                memberRole: schema.companyMembers.role,
                name: schema.users.name,
                email: schema.users.email,
                userStatus: schema.users.status,
            })
            .from(schema.companyMembers)
            .innerJoin(schema.users, eq(schema.users.id, schema.companyMembers.userId))
            .where(eq(schema.companyMembers.companyId, companyId))
            .orderBy(asc(schema.companyMembers.createdAt)),
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(schema.challenges)
            .where(eq(schema.challenges.companyId, companyId)),
    ]);

    const company = companyRows[0];
    if (!company) throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");

    return {
        ...company,
        challengesCount: challengeCountRows[0]?.count ?? 0,
        verifications,
        members,
    };
}

/** Danh sách sinh viên (lọc khoa, ngành, xác minh, trạng thái tài khoản, tìm kiếm). */
export async function listStudents(actor: Actor, input: Partial<StudentFilter> = {}): Promise<Page<Record<string, unknown>>> {
    assertSchoolActor(actor);
    const filter = parseOrThrow(studentFilterSchema.safeParse(input));
    const conds: SQL[] = [eq(schema.users.role, "STUDENT")];

    if (filter.facultyId) conds.push(eq(schema.studentProfiles.facultyId, filter.facultyId));
    if (filter.majorId) conds.push(eq(schema.studentProfiles.majorId, filter.majorId));
    if (filter.verified === true) conds.push(isNotNull(schema.studentProfiles.verifiedAt));
    if (filter.verified === false) conds.push(isNull(schema.studentProfiles.verifiedAt));
    if (filter.status) conds.push(eq(schema.users.status, filter.status));
    if (filter.q) {
        const pattern = `%${escapeLike(filter.q)}%`;
        conds.push(sql`(
            f_unaccent(lower(${schema.users.name})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
            OR COALESCE(${schema.studentProfiles.studentCode}, '') ILIKE ${pattern} ESCAPE '\\'
            OR ${schema.users.email} ILIKE ${pattern} ESCAPE '\\'
        )`);
    }
    if (filter.cursor) {
        conds.push(descTimeCursorCondition(schema.studentProfiles.createdAt, schema.studentProfiles.id, decodeCursor(filter.cursor)));
    }

    const rows = await db
        .select({
            id: schema.studentProfiles.id,
            userId: schema.users.id,
            name: schema.users.name,
            email: schema.users.email,
            userStatus: schema.users.status,
            studentCode: schema.studentProfiles.studentCode,
            facultyId: schema.studentProfiles.facultyId,
            facultyName: schema.faculties.name,
            majorId: schema.studentProfiles.majorId,
            majorName: schema.majors.name,
            yearOfStudy: schema.studentProfiles.yearOfStudy,
            completeness: schema.studentProfiles.completeness,
            verifiedAt: schema.studentProfiles.verifiedAt,
            verifiedBy: schema.studentProfiles.verifiedBy,
            createdAt: schema.studentProfiles.createdAt,
        })
        .from(schema.studentProfiles)
        .innerJoin(schema.users, eq(schema.users.id, schema.studentProfiles.userId))
        .leftJoin(schema.faculties, eq(schema.faculties.id, schema.studentProfiles.facultyId))
        .leftJoin(schema.majors, eq(schema.majors.id, schema.studentProfiles.majorId))
        .where(and(...conds))
        .orderBy(desc(schema.studentProfiles.createdAt), desc(schema.studentProfiles.id))
        .limit(filter.limit + 1);

    return paginateRows(rows, filter.limit);
}

/** Danh sách khoa kèm số ngành và số sinh viên. */
export async function listFaculties(actor: Actor, schoolId?: string) {
    assertSchoolActor(actor);
    if (schoolId) assertUuidOrNotFound(schoolId, "Không tìm thấy trường");

    const rows = await db
        .select({
            id: schema.faculties.id,
            schoolId: schema.faculties.schoolId,
            schoolName: schema.schools.name,
            name: schema.faculties.name,
            code: schema.faculties.code,
            createdAt: schema.faculties.createdAt,
            updatedAt: schema.faculties.updatedAt,
            majorsCount: sql<number>`(SELECT count(*)::int FROM ${schema.majors} m WHERE m.faculty_id = ${schema.faculties.id})`,
            studentsCount: sql<number>`(SELECT count(*)::int FROM ${schema.studentProfiles} sp WHERE sp.faculty_id = ${schema.faculties.id})`,
        })
        .from(schema.faculties)
        .innerJoin(schema.schools, eq(schema.schools.id, schema.faculties.schoolId))
        .where(schoolId ? eq(schema.faculties.schoolId, schoolId) : undefined)
        .orderBy(asc(schema.faculties.code));

    return rows;
}

/** Danh sách ngành học (lọc tùy chọn theo khoa). */
export async function listMajors(actor: Actor, facultyId?: string) {
    assertSchoolActor(actor);
    if (facultyId) assertUuidOrNotFound(facultyId, "Không tìm thấy khoa");

    return db
        .select({
            id: schema.majors.id,
            facultyId: schema.majors.facultyId,
            facultyName: schema.faculties.name,
            name: schema.majors.name,
            code: schema.majors.code,
            createdAt: schema.majors.createdAt,
            updatedAt: schema.majors.updatedAt,
            studentsCount: sql<number>`(SELECT count(*)::int FROM ${schema.studentProfiles} sp WHERE sp.major_id = ${schema.majors.id})`,
        })
        .from(schema.majors)
        .innerJoin(schema.faculties, eq(schema.faculties.id, schema.majors.facultyId))
        .where(facultyId ? eq(schema.majors.facultyId, facultyId) : undefined)
        .orderBy(asc(schema.majors.code));
}

/** Danh sách kỹ năng (tìm có/không dấu, lọc nhóm, phân trang cursor). */
export async function listSkills(actor: Actor, input: Partial<SkillFilter> = {}): Promise<Page<Record<string, unknown>>> {
    assertSchoolActor(actor);
    const filter = parseOrThrow(skillFilterSchema.safeParse(input));
    const conds: SQL[] = [];

    if (filter.category) conds.push(eq(schema.skills.category, filter.category));
    if (filter.q) {
        const pattern = `%${escapeLike(filter.q)}%`;
        conds.push(sql`(
            f_unaccent(lower(${schema.skills.name})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
            OR ${schema.skills.slug} ILIKE ${pattern} ESCAPE '\\'
        )`);
    }
    if (filter.cursor) {
        conds.push(descTimeCursorCondition(schema.skills.createdAt, schema.skills.id, decodeCursor(filter.cursor)));
    }

    const rows = await db
        .select({
            id: schema.skills.id,
            name: schema.skills.name,
            slug: schema.skills.slug,
            category: schema.skills.category,
            createdAt: schema.skills.createdAt,
            updatedAt: schema.skills.updatedAt,
        })
        .from(schema.skills)
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(desc(schema.skills.createdAt), desc(schema.skills.id))
        .limit(filter.limit + 1);

    return paginateRows(rows, filter.limit);
}

/** Danh sách tài khoản cán bộ nhà trường (SCHOOL). */
export async function listStaff(actor: Actor, input: Partial<StaffFilter> = {}): Promise<Page<Record<string, unknown>>> {
    assertSchoolActor(actor);
    const filter = parseOrThrow(staffFilterSchema.safeParse(input));
    const conds: SQL[] = [eq(schema.users.role, "SCHOOL")];

    if (filter.status) conds.push(eq(schema.users.status, filter.status));
    if (filter.q) {
        const pattern = `%${escapeLike(filter.q)}%`;
        conds.push(sql`(
            f_unaccent(lower(${schema.users.name})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
            OR ${schema.users.email} ILIKE ${pattern} ESCAPE '\\'
        )`);
    }
    if (filter.cursor) {
        conds.push(descTimeCursorCondition(schema.users.createdAt, schema.users.id, decodeCursor(filter.cursor)));
    }

    const rows = await db
        .select({
            id: schema.users.id,
            name: schema.users.name,
            email: schema.users.email,
            status: schema.users.status,
            emailVerified: schema.users.emailVerified,
            lastLoginAt: schema.users.lastLoginAt,
            createdAt: schema.users.createdAt,
        })
        .from(schema.users)
        .where(and(...conds))
        .orderBy(desc(schema.users.createdAt), desc(schema.users.id))
        .limit(filter.limit + 1);

    return paginateRows(rows, filter.limit);
}

/** Đọc toàn bộ cài đặt hệ thống theo danh sách SETTING_DEFAULTS. */
export async function getSettings(actor: Actor): Promise<Record<SettingKey, unknown>> {
    assertSchoolActor(actor);
    const keys = Object.keys(SETTING_DEFAULTS) as SettingKey[];
    const values = await Promise.all(keys.map(async (k) => [k, await getSetting(k)] as const));
    return Object.fromEntries(values) as Record<SettingKey, unknown>;
}

/** Nhật ký thao tác hệ thống (chỉ đọc, lọc actor, action, entity, khoảng thời gian, cursor). */
export async function queryAuditLogs(actor: Actor, input: Partial<AuditLogFilter> = {}): Promise<Page<Record<string, unknown>>> {
    assertSchoolActor(actor);
    const filter = parseOrThrow(auditLogFilterSchema.safeParse(input));
    const conds: SQL[] = [];

    if (filter.actorId) conds.push(eq(schema.auditLogs.actorId, filter.actorId));
    if (filter.action) conds.push(eq(schema.auditLogs.action, filter.action));
    if (filter.entityType) conds.push(eq(schema.auditLogs.entityType, filter.entityType));
    if (filter.entityId) conds.push(eq(schema.auditLogs.entityId, filter.entityId));
    if (filter.from) conds.push(gte(schema.auditLogs.createdAt, filter.from));
    if (filter.to) conds.push(lte(schema.auditLogs.createdAt, filter.to));
    if (filter.cursor) {
        conds.push(descTimeCursorCondition(schema.auditLogs.createdAt, schema.auditLogs.id, decodeCursor(filter.cursor)));
    }

    const rows = await db
        .select({
            id: schema.auditLogs.id,
            actorId: schema.auditLogs.actorId,
            actorName: schema.users.name,
            actorEmail: schema.users.email,
            actorRole: schema.users.role,
            action: schema.auditLogs.action,
            entityType: schema.auditLogs.entityType,
            entityId: schema.auditLogs.entityId,
            before: schema.auditLogs.before,
            after: schema.auditLogs.after,
            requestId: schema.auditLogs.requestId,
            createdAt: schema.auditLogs.createdAt,
        })
        .from(schema.auditLogs)
        .leftJoin(schema.users, eq(schema.users.id, schema.auditLogs.actorId))
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(desc(schema.auditLogs.createdAt), desc(schema.auditLogs.id))
        .limit(filter.limit + 1);

    return paginateRows(rows, filter.limit);
}

/** Danh sách bài toán đang chạy (OPEN đến GRADING) kèm số đơn và các mốc hạn. */
export async function listActiveChallenges(actor: Actor, input: Partial<ActiveChallengeFilter> = {}): Promise<Page<Record<string, unknown>>> {
    assertSchoolActor(actor);
    const filter = parseOrThrow(activeChallengeFilterSchema.safeParse(input));
    const activeStatuses = ["OPEN", "SCREENING", "IN_PROGRESS", "GRADING"] as const;
    const conds: SQL[] = [filter.status ? eq(schema.challenges.status, filter.status) : inArray(schema.challenges.status, [...activeStatuses])];

    if (filter.q) {
        const pattern = `%${escapeLike(filter.q)}%`;
        conds.push(sql`(
            f_unaccent(lower(${schema.challenges.title})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
            OR f_unaccent(lower(${schema.companies.name})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'
        )`);
    }
    if (filter.cursor) {
        conds.push(descTimeCursorCondition(schema.challenges.createdAt, schema.challenges.id, decodeCursor(filter.cursor)));
    }

    const rows = await db
        .select({
            id: schema.challenges.id,
            title: schema.challenges.title,
            status: schema.challenges.status,
            companyId: schema.challenges.companyId,
            companyName: schema.companies.name,
            candidateSlots: schema.challenges.candidateSlots,
            positions: schema.challenges.positions,
            opensAt: schema.challenges.opensAt,
            applyDeadline: schema.challenges.applyDeadline,
            workStartsAt: schema.challenges.workStartsAt,
            submitDeadline: schema.challenges.submitDeadline,
            resultsDueAt: schema.challenges.resultsDueAt,
            createdAt: schema.challenges.createdAt,
        })
        .from(schema.challenges)
        .innerJoin(schema.companies, eq(schema.companies.id, schema.challenges.companyId))
        .where(and(...conds))
        .orderBy(desc(schema.challenges.createdAt), desc(schema.challenges.id))
        .limit(filter.limit + 1);

    const page = paginateRows(rows, filter.limit);
    const ids = page.items.map((r) => r.id);
    if (ids.length === 0) return page;

    const counts = await db
        .select({
            challengeId: schema.applications.challengeId,
            totalApps: sql<number>`count(*)::int`,
            shortlistedApps: sql<number>`count(*) FILTER (WHERE ${schema.applications.shortlistedAt} IS NOT NULL)::int`,
            submittedApps: sql<number>`count(*) FILTER (WHERE ${schema.applications.submittedAt} IS NOT NULL)::int`,
        })
        .from(schema.applications)
        .where(and(inArray(schema.applications.challengeId, ids), ne(schema.applications.status, "WITHDRAWN")))
        .groupBy(schema.applications.challengeId);

    const countMap = new Map(counts.map((c) => [c.challengeId, c]));
    return {
        items: page.items.map((r) => ({
            ...r,
            applicationsCount: countMap.get(r.id)?.totalApps ?? 0,
            shortlistedCount: countMap.get(r.id)?.shortlistedApps ?? 0,
            submittedCount: countMap.get(r.id)?.submittedApps ?? 0,
        })),
        nextCursor: page.nextCursor,
    };
}

/** Danh sách bài toán/doanh nghiệp trễ hạn công bố kết quả (resultsDueAt < now và chưa công bố). */
export async function listOverdueResults(
    actor: Actor,
    input: Partial<PaginationFilter> = {},
    clock?: Clock,
): Promise<Page<Record<string, unknown>>> {
    assertSchoolActor(actor);
    const filter = parseOrThrow(paginationOnlySchema.safeParse(input));
    const now = clock?.now ?? new Date();
    const conds: SQL[] = [
        isNotNull(schema.challenges.resultsDueAt),
        lt(schema.challenges.resultsDueAt, now),
        isNull(schema.challenges.resultsPublishedAt),
        ne(schema.challenges.status, "CLOSED"),
        ne(schema.challenges.status, "CANCELLED"),
        ne(schema.challenges.status, "REJECTED"),
    ];
    if (filter.cursor) {
        conds.push(descTimeCursorCondition(schema.challenges.createdAt, schema.challenges.id, decodeCursor(filter.cursor)));
    }

    const rows = await db
        .select({
            id: schema.challenges.id,
            title: schema.challenges.title,
            status: schema.challenges.status,
            companyId: schema.challenges.companyId,
            companyName: schema.companies.name,
            companyStatus: schema.companies.status,
            submitDeadline: schema.challenges.submitDeadline,
            resultsDueAt: schema.challenges.resultsDueAt,
            createdAt: schema.challenges.createdAt,
        })
        .from(schema.challenges)
        .innerJoin(schema.companies, eq(schema.companies.id, schema.challenges.companyId))
        .where(and(...conds))
        .orderBy(desc(schema.challenges.createdAt), desc(schema.challenges.id))
        .limit(filter.limit + 1);

    const page = paginateRows(rows, filter.limit);
    const items = page.items.map((r) => ({
        ...r,
        overdueHours: r.resultsDueAt ? Math.max(0, Math.floor((now.getTime() - r.resultsDueAt.getTime()) / 3_600_000)) : 0,
    }));
    return { items, nextCursor: page.nextCursor };
}

/** Danh sách yêu cầu phúc tra. */
export async function listAppeals(actor: Actor, input: Partial<AppealFilter> = {}): Promise<Page<Record<string, unknown>>> {
    assertSchoolActor(actor);
    const filter = parseOrThrow(appealFilterSchema.safeParse(input));
    const conds: SQL[] = [];
    if (filter.status) conds.push(eq(schema.appeals.status, filter.status));
    if (filter.challengeId) conds.push(eq(schema.appeals.challengeId, filter.challengeId));
    if (filter.cursor) {
        conds.push(descTimeCursorCondition(schema.appeals.createdAt, schema.appeals.id, decodeCursor(filter.cursor)));
    }

    const rows = await db
        .select({
            id: schema.appeals.id,
            applicationId: schema.appeals.applicationId,
            challengeId: schema.appeals.challengeId,
            challengeTitle: schema.challenges.title,
            companyId: schema.companies.id,
            companyName: schema.companies.name,
            studentId: schema.studentProfiles.id,
            studentCode: schema.studentProfiles.studentCode,
            studentName: schema.users.name,
            status: schema.appeals.status,
            reason: schema.appeals.reason,
            companyReply: schema.appeals.companyReply,
            resolution: schema.appeals.resolution,
            resolvedBy: schema.appeals.resolvedBy,
            resolvedAt: schema.appeals.resolvedAt,
            createdAt: schema.appeals.createdAt,
        })
        .from(schema.appeals)
        .innerJoin(schema.challenges, eq(schema.challenges.id, schema.appeals.challengeId))
        .innerJoin(schema.companies, eq(schema.companies.id, schema.challenges.companyId))
        .innerJoin(schema.applications, eq(schema.applications.id, schema.appeals.applicationId))
        .innerJoin(schema.studentProfiles, eq(schema.studentProfiles.id, schema.applications.studentId))
        .innerJoin(schema.users, eq(schema.users.id, schema.studentProfiles.userId))
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(desc(schema.appeals.createdAt), desc(schema.appeals.id))
        .limit(filter.limit + 1);

    return paginateRows(rows, filter.limit);
}

/** Chi tiết một yêu cầu phúc tra kèm điểm chấm và nhận xét. */
export async function getAppealDetail(actor: Actor, appealId: string) {
    assertSchoolActor(actor);
    assertUuidOrNotFound(appealId, "Không tìm thấy yêu cầu phúc tra");

    const [row] = await db
        .select({
            id: schema.appeals.id,
            applicationId: schema.appeals.applicationId,
            challengeId: schema.appeals.challengeId,
            challengeTitle: schema.challenges.title,
            companyId: schema.companies.id,
            companyName: schema.companies.name,
            studentId: schema.studentProfiles.id,
            studentCode: schema.studentProfiles.studentCode,
            studentName: schema.users.name,
            studentEmail: schema.users.email,
            applicationStatus: schema.applications.status,
            status: schema.appeals.status,
            reason: schema.appeals.reason,
            companyReply: schema.appeals.companyReply,
            resolution: schema.appeals.resolution,
            resolvedBy: schema.appeals.resolvedBy,
            resolvedAt: schema.appeals.resolvedAt,
            createdAt: schema.appeals.createdAt,
            updatedAt: schema.appeals.updatedAt,
        })
        .from(schema.appeals)
        .innerJoin(schema.challenges, eq(schema.challenges.id, schema.appeals.challengeId))
        .innerJoin(schema.companies, eq(schema.companies.id, schema.challenges.companyId))
        .innerJoin(schema.applications, eq(schema.applications.id, schema.appeals.applicationId))
        .innerJoin(schema.studentProfiles, eq(schema.studentProfiles.id, schema.applications.studentId))
        .innerJoin(schema.users, eq(schema.users.id, schema.studentProfiles.userId))
        .where(eq(schema.appeals.id, appealId))
        .limit(1);

    if (!row) throw new AppError("NOT_FOUND", "Không tìm thấy yêu cầu phúc tra");

    const [resultRows, scoreRows] = await Promise.all([
        db.select().from(schema.results).where(eq(schema.results.applicationId, row.applicationId)).limit(1),
        db
            .select({
                criterionId: schema.scores.criterionId,
                criterionName: schema.challengeCriteria.name,
                graderId: schema.scores.graderId,
                graderName: schema.users.name,
                score: schema.scores.score,
                comment: schema.scores.comment,
            })
            .from(schema.scores)
            .innerJoin(schema.challengeCriteria, eq(schema.challengeCriteria.id, schema.scores.criterionId))
            .innerJoin(schema.users, eq(schema.users.id, schema.scores.graderId))
            .where(eq(schema.scores.applicationId, row.applicationId)),
    ]);

    return {
        ...row,
        result: resultRows[0] ?? null,
        scores: scoreRows,
    };
}

/** Danh sách báo cáo vi phạm. */
export async function listViolationReports(actor: Actor, input: Partial<ViolationReportFilter> = {}): Promise<Page<Record<string, unknown>>> {
    assertSchoolActor(actor);
    const filter = parseOrThrow(violationReportFilterSchema.safeParse(input));
    const conds: SQL[] = [];
    if (filter.status) conds.push(eq(schema.violationReports.status, filter.status));
    if (filter.challengeId) conds.push(eq(schema.violationReports.challengeId, filter.challengeId));
    if (filter.cursor) {
        conds.push(descTimeCursorCondition(schema.violationReports.createdAt, schema.violationReports.id, decodeCursor(filter.cursor)));
    }

    const rows = await db
        .select({
            id: schema.violationReports.id,
            challengeId: schema.violationReports.challengeId,
            challengeTitle: schema.challenges.title,
            companyId: schema.companies.id,
            companyName: schema.companies.name,
            reporterId: schema.violationReports.reporterId,
            reporterName: schema.users.name,
            reporterRole: schema.users.role,
            reason: schema.violationReports.reason,
            status: schema.violationReports.status,
            resolution: schema.violationReports.resolution,
            createdAt: schema.violationReports.createdAt,
            updatedAt: schema.violationReports.updatedAt,
        })
        .from(schema.violationReports)
        .innerJoin(schema.challenges, eq(schema.challenges.id, schema.violationReports.challengeId))
        .innerJoin(schema.companies, eq(schema.companies.id, schema.challenges.companyId))
        .innerJoin(schema.users, eq(schema.users.id, schema.violationReports.reporterId))
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(desc(schema.violationReports.createdAt), desc(schema.violationReports.id))
        .limit(filter.limit + 1);

    return paginateRows(rows, filter.limit);
}

const SCORE_BANDS = [
    { band: "0-20", min: 0, max: 20 },
    { band: "20-40", min: 20, max: 40 },
    { band: "40-60", min: 40, max: 60 },
    { band: "60-80", min: 60, max: 80 },
    { band: "80-100", min: 80, max: 100 },
] as const;

type BucketCounts = { b0_20: number; b20_40: number; b40_60: number; b60_80: number; b80_100: number };

function formatBuckets(r: BucketCounts) {
    return { "0-20": r.b0_20, "20-40": r.b20_40, "40-60": r.b40_60, "60-80": r.b60_80, "80-100": r.b80_100 };
}

function bucketSelectColumns() {
    return {
        count: sql<number>`count(*)::int`,
        avgFitScore: sql<number>`coalesce(round(avg(${schema.matchScores.fitScore}), 2), 0)::float`,
        b0_20: sql<number>`count(*) FILTER (WHERE ${schema.matchScores.fitScore} < 20)::int`,
        b20_40: sql<number>`count(*) FILTER (WHERE ${schema.matchScores.fitScore} >= 20 AND ${schema.matchScores.fitScore} < 40)::int`,
        b40_60: sql<number>`count(*) FILTER (WHERE ${schema.matchScores.fitScore} >= 40 AND ${schema.matchScores.fitScore} < 60)::int`,
        b60_80: sql<number>`count(*) FILTER (WHERE ${schema.matchScores.fitScore} >= 60 AND ${schema.matchScores.fitScore} < 80)::int`,
        b80_100: sql<number>`count(*) FILTER (WHERE ${schema.matchScores.fitScore} >= 80)::int`,
    };
}

async function queryFacultyDistribution(whereClause: SQL | undefined) {
    const rows = await db
        .select({
            facultyId: schema.studentProfiles.facultyId,
            facultyName: schema.faculties.name,
            ...bucketSelectColumns(),
        })
        .from(schema.matchScores)
        .innerJoin(schema.studentProfiles, eq(schema.studentProfiles.id, schema.matchScores.studentId))
        .leftJoin(schema.faculties, eq(schema.faculties.id, schema.studentProfiles.facultyId))
        .where(whereClause)
        .groupBy(schema.studentProfiles.facultyId, schema.faculties.name);

    return rows.map((r) => ({
        facultyId: r.facultyId,
        facultyName: r.facultyName ?? "Chưa phân khoa",
        count: r.count,
        avgFitScore: r.avgFitScore,
        buckets: formatBuckets(r),
    }));
}

async function queryMajorDistribution(whereClause: SQL | undefined) {
    const rows = await db
        .select({
            majorId: schema.studentProfiles.majorId,
            majorName: schema.majors.name,
            facultyId: schema.studentProfiles.facultyId,
            facultyName: schema.faculties.name,
            ...bucketSelectColumns(),
        })
        .from(schema.matchScores)
        .innerJoin(schema.studentProfiles, eq(schema.studentProfiles.id, schema.matchScores.studentId))
        .leftJoin(schema.majors, eq(schema.majors.id, schema.studentProfiles.majorId))
        .leftJoin(schema.faculties, eq(schema.faculties.id, schema.studentProfiles.facultyId))
        .where(whereClause)
        .groupBy(schema.studentProfiles.majorId, schema.majors.name, schema.studentProfiles.facultyId, schema.faculties.name);

    return rows.map((r) => ({
        majorId: r.majorId,
        majorName: r.majorName ?? "Chưa phân ngành",
        facultyId: r.facultyId,
        facultyName: r.facultyName ?? "Chưa phân khoa",
        count: r.count,
        avgFitScore: r.avgFitScore,
        buckets: formatBuckets(r),
    }));
}

async function queryBandSelectionRates(whereClause: SQL | undefined) {
    const bandCase = sql<string>`CASE
        WHEN ${schema.matchScores.fitScore} < 20 THEN '0-20'
        WHEN ${schema.matchScores.fitScore} < 40 THEN '20-40'
        WHEN ${schema.matchScores.fitScore} < 60 THEN '40-60'
        WHEN ${schema.matchScores.fitScore} < 80 THEN '60-80'
        ELSE '80-100'
    END`;

    const bandRows = await db
        .select({
            band: bandCase,
            totalApplications: sql<number>`count(*)::int`,
            selectedCount: sql<number>`count(*) FILTER (WHERE ${schema.applications.status} = 'SELECTED')::int`,
        })
        .from(schema.matchScores)
        .innerJoin(schema.studentProfiles, eq(schema.studentProfiles.id, schema.matchScores.studentId))
        .innerJoin(
            schema.applications,
            or(
                eq(schema.applications.id, schema.matchScores.applicationId),
                and(
                    isNull(schema.matchScores.applicationId),
                    eq(schema.applications.challengeId, schema.matchScores.challengeId),
                    eq(schema.applications.studentId, schema.matchScores.studentId),
                ),
            ),
        )
        .where(whereClause)
        .groupBy(bandCase);

    const bandMap = new Map(bandRows.map((b) => [b.band, b]));
    return SCORE_BANDS.map((def) => {
        const hit = bandMap.get(def.band);
        const total = hit?.totalApplications ?? 0;
        const selected = hit?.selectedCount ?? 0;
        return {
            band: def.band,
            min: def.min,
            max: def.max,
            totalApplications: total,
            selectedCount: selected,
            selectionRate: total > 0 ? Number((selected / total).toFixed(4)) : 0,
        };
    });
}

/** Phân bố điểm phù hợp theo khoa/ngành (từ match_scores SNAPSHOT) và tỷ lệ được chọn theo khoảng điểm. */
export async function getAiScoreDistribution(actor: Actor, input: Partial<AiDistributionFilter> = {}) {
    assertSchoolActor(actor);
    const filter = parseOrThrow(aiDistributionFilterSchema.safeParse(input));
    const conds: SQL[] = [eq(schema.matchScores.kind, "SNAPSHOT")];
    if (filter.challengeId) conds.push(eq(schema.matchScores.challengeId, filter.challengeId));
    if (filter.facultyId) conds.push(eq(schema.studentProfiles.facultyId, filter.facultyId));
    if (filter.majorId) conds.push(eq(schema.studentProfiles.majorId, filter.majorId));
    const whereClause = and(...conds);

    const [byFaculty, byMajor, selectionRatesByBand] = await Promise.all([
        queryFacultyDistribution(whereClause),
        queryMajorDistribution(whereClause),
        queryBandSelectionRates(whereClause),
    ]);
    return { byFaculty, byMajor, selectionRatesByBand };
}

/** Danh sách phản hồi điểm AI (match_feedback). */
export async function listMatchFeedback(actor: Actor, input: Partial<MatchFeedbackFilter> = {}): Promise<Page<Record<string, unknown>>> {
    assertSchoolActor(actor);
    const filter = parseOrThrow(matchFeedbackFilterSchema.safeParse(input));
    const conds: SQL[] = [];
    if (filter.status) conds.push(eq(schema.matchFeedback.status, filter.status));
    if (filter.challengeId) conds.push(eq(schema.matchFeedback.challengeId, filter.challengeId));
    if (filter.cursor) {
        conds.push(descTimeCursorCondition(schema.matchFeedback.createdAt, schema.matchFeedback.id, decodeCursor(filter.cursor)));
    }

    const rows = await db
        .select({
            id: schema.matchFeedback.id,
            userId: schema.matchFeedback.userId,
            userName: schema.users.name,
            userRole: schema.users.role,
            challengeId: schema.matchFeedback.challengeId,
            challengeTitle: schema.challenges.title,
            studentId: schema.matchFeedback.studentId,
            studentCode: schema.studentProfiles.studentCode,
            message: schema.matchFeedback.message,
            status: schema.matchFeedback.status,
            createdAt: schema.matchFeedback.createdAt,
            updatedAt: schema.matchFeedback.updatedAt,
        })
        .from(schema.matchFeedback)
        .innerJoin(schema.users, eq(schema.users.id, schema.matchFeedback.userId))
        .innerJoin(schema.challenges, eq(schema.challenges.id, schema.matchFeedback.challengeId))
        .innerJoin(schema.studentProfiles, eq(schema.studentProfiles.id, schema.matchFeedback.studentId))
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(desc(schema.matchFeedback.createdAt), desc(schema.matchFeedback.id))
        .limit(filter.limit + 1);

    const page = paginateRows(rows, filter.limit);
    if (page.items.length === 0) return page;

    // Kèm điểm AI đang bị báo sai để người xem biết sai ở thành phần nào; ưu tiên điểm chốt lúc ứng tuyển.
    const scoreRows = await db
        .select({
            challengeId: schema.matchScores.challengeId,
            studentId: schema.matchScores.studentId,
            kind: schema.matchScores.kind,
            fitScore: schema.matchScores.fitScore,
            potentialScore: schema.matchScores.potentialScore,
            components: schema.matchScores.components,
            explanation: schema.matchScores.explanation,
            algorithmVersion: schema.matchScores.algorithmVersion,
        })
        .from(schema.matchScores)
        .where(and(
            inArray(schema.matchScores.challengeId, page.items.map((r) => r.challengeId)),
            inArray(schema.matchScores.studentId, page.items.map((r) => r.studentId)),
        ));
    const scoreOf = (challengeId: string, studentId: string) => {
        const mine = scoreRows.filter((s) => s.challengeId === challengeId && s.studentId === studentId);
        return mine.find((s) => s.kind === "SNAPSHOT") ?? mine[0] ?? null;
    };

    return { ...page, items: page.items.map((r) => ({ ...r, score: scoreOf(r.challengeId, r.studentId) })) };
}

/** Danh sách các phiên bản thuật toán matching. */
export async function listAlgorithmVersions(actor: Actor) {
    assertSchoolActor(actor);
    return db
        .select({
            id: schema.algorithmVersions.id,
            version: schema.algorithmVersions.version,
            weights: schema.algorithmVersions.weights,
            reason: schema.algorithmVersions.reason,
            createdBy: schema.algorithmVersions.createdBy,
            createdByName: schema.users.name,
            createdAt: schema.algorithmVersions.createdAt,
        })
        .from(schema.algorithmVersions)
        .leftJoin(schema.users, eq(schema.users.id, schema.algorithmVersions.createdBy))
        .orderBy(desc(schema.algorithmVersions.version));
}

const SENSITIVE_DATA_KEYS = new Set(["to", "email", "html", "text", "password", "token", "secret", "phone"]);

function sanitizeJobData(jobName: string, raw: unknown): Record<string, unknown> {
    if (!raw || typeof raw !== "object") return {};
    const obj = raw as Record<string, unknown>;
    if (jobName === "mail.send") {
        return {
            subject: typeof obj.subject === "string" ? obj.subject : "",
            to: "[REDACTED]",
            bodyRedacted: true,
        };
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
        clean[k] = SENSITIVE_DATA_KEYS.has(k.toLowerCase()) ? "[REDACTED]" : v;
    }
    return clean;
}

/** Trạng thái hàng đợi BullMQ và tối đa 50 job hỏng (chỉ đọc, ẩn dữ liệu nhạy cảm). */
export async function getQueueStatus(actor: Actor) {
    assertSchoolActor(actor);
    try {
        const queue = getQueue();
        const [counts, failedJobs] = await Promise.all([
            queue.getJobCounts("waiting", "active", "completed", "failed", "delayed"),
            queue.getFailed(0, 50),
        ]);
        const failed = failedJobs.map((job) => ({
            id: job.id ?? null,
            name: job.name,
            failedReason: job.failedReason ?? "Unknown error",
            attemptsMade: job.attemptsMade,
            timestamp: job.timestamp,
            processedOn: job.processedOn ?? null,
            finishedOn: job.finishedOn ?? null,
            data: sanitizeJobData(job.name, job.data),
        }));
        return { counts, failed };
    } catch (err) {
        log.error({ err: (err as Error).message, requestId: actor.requestId }, "failed to inspect queue");
        throw new AppError("INTERNAL", "Không thể đọc trạng thái hàng đợi");
    }
}
