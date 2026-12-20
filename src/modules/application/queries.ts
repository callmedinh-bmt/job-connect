import { and, asc, desc, eq, gte, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { Actor } from "@/lib/session";
import { APPLICATION_STATUS, type ApplicationStatus } from "../common/enums";
import { AppError } from "../common/errors";
import type { Page } from "../common/types";
import { applicantFilterSchema, type ApplicantFilter } from "./dto";
import {
    assertApplicationDetailAccess,
    assertCompanyChallengeMember,
    assertStudentActor,
    canSeeApplicantContact,
} from "./policy";

interface ApplicantCursor {
    v: string | number | null;
    a: string;
    id: string;
}

const VALID_STATUSES: ReadonlySet<string> = new Set(APPLICATION_STATUS);

function encodeCursor(c: ApplicantCursor): string {
    return Buffer.from(JSON.stringify(c), "utf8").toString("base64url");
}

function decodeCursor(raw: string): ApplicantCursor {
    try {
        const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<ApplicantCursor>;
        if (!parsed || typeof parsed.a !== "string" || typeof parsed.id !== "string") throw new Error("invalid");
        return { v: parsed.v ?? null, a: parsed.a, id: parsed.id };
    } catch {
        throw new AppError("VALIDATION", "Con trỏ phân trang không hợp lệ");
    }
}

function addScoreAndEvidenceConditions(challengeId: string, filter: ApplicantFilter, conds: SQL[]): void {
    if (filter.fitMin !== undefined) {
        conds.push(eq(schema.studentProfiles.aiScoreVisible, true), gte(schema.matchScores.fitScore, filter.fitMin));
    }
    if (filter.fitMax !== undefined) {
        conds.push(eq(schema.studentProfiles.aiScoreVisible, true), lte(schema.matchScores.fitScore, filter.fitMax));
    }
    if (filter.potentialMin !== undefined) {
        conds.push(eq(schema.studentProfiles.aiScoreVisible, true), gte(schema.matchScores.potentialScore, filter.potentialMin));
    }
    if (filter.workScoreMin !== undefined) {
        conds.push(sql`(${schema.results.total})::numeric >= ${filter.workScoreMin}`);
    }
    if (filter.requiredMet === true) {
        conds.push(
            eq(schema.studentProfiles.aiScoreVisible, true),
            sql`${schema.matchScores.id} IS NOT NULL`,
            sql`jsonb_array_length(coalesce(${schema.matchScores.explanation}->'missingSkills', '[]'::jsonb)) = 0`,
        );
    }
    if (filter.hasEvidence === true) {
        conds.push(
            sql`(EXISTS (SELECT 1 FROM ${schema.studentProjects} sp WHERE sp.student_id = ${schema.applications.studentId}) OR EXISTS (SELECT 1 FROM ${schema.studentSkills} ss WHERE ss.student_id = ${schema.applications.studentId} AND ss.evidence_url IS NOT NULL))`,
        );
    }
    if (filter.hasPrevious === true) {
        conds.push(
            eq(schema.studentProfiles.shareResultsEnabled, true),
            sql`EXISTS (SELECT 1 FROM ${schema.results} pr JOIN ${schema.applications} pa ON pa.id = pr.application_id WHERE pa.student_id = ${schema.applications.studentId} AND pr.published_at IS NOT NULL AND pa.challenge_id <> ${challengeId})`,
        );
    }
}

function buildFilterConditions(challengeId: string, filter: ApplicantFilter): SQL[] {
    const conds: SQL[] = [eq(schema.applications.challengeId, challengeId), isNull(schema.applications.purgedAt)];
    if (filter.q) {
        const pattern = `%${filter.q}%`;
        conds.push(
            sql`(f_unaccent(lower(${schema.users.name})) LIKE f_unaccent(lower(${pattern})) OR ${schema.studentProfiles.studentCode} ILIKE ${pattern})`,
        );
    }
    if (filter.status) {
        if (!VALID_STATUSES.has(filter.status)) throw new AppError("VALIDATION", "Trạng thái lọc không hợp lệ");
        conds.push(eq(schema.applications.status, filter.status as ApplicationStatus));
    }
    if (filter.majorId) conds.push(eq(schema.studentProfiles.majorId, filter.majorId));
    if (filter.minGpa !== undefined) conds.push(sql`(${schema.studentProfiles.gpa})::numeric >= ${filter.minGpa}`);
    if (filter.skillIds && filter.skillIds.length > 0) {
        const arr = sql`ARRAY[${sql.join(filter.skillIds.map((id) => sql`${id}::uuid`), sql`, `)}]`;
        conds.push(
            sql`(SELECT count(DISTINCT ${schema.studentSkills.skillId}) FROM ${schema.studentSkills} WHERE ${schema.studentSkills.studentId} = ${schema.applications.studentId} AND ${schema.studentSkills.skillId} = ANY(${arr})) = ${filter.skillIds.length}`,
        );
    }
    addScoreAndEvidenceConditions(challengeId, filter, conds);
    return conds;
}

function getSortSqlExpr(sort: ApplicantFilter["sort"]): SQL | null {
    if (sort === "fit") return sql`CASE WHEN ${schema.studentProfiles.aiScoreVisible} THEN ${schema.matchScores.fitScore} ELSE NULL END`;
    if (sort === "potential") return sql`CASE WHEN ${schema.studentProfiles.aiScoreVisible} THEN ${schema.matchScores.potentialScore} ELSE NULL END`;
    if (sort === "workScore") return sql`(${schema.results.total})::numeric`;
    if (sort === "gpa") return sql`(${schema.studentProfiles.gpa})::numeric`;
    return null;
}

function buildCursorCondition(sort: ApplicantFilter["sort"], cursor: ApplicantCursor): SQL {
    const cDate = new Date(cursor.a);
    const tieCond = or(
        lt(schema.applications.appliedAt, cDate),
        and(eq(schema.applications.appliedAt, cDate), lt(schema.applications.id, cursor.id)),
    )!;
    const expr = getSortSqlExpr(sort);
    if (!expr) return tieCond;
    if (cursor.v === null) return and(sql`${expr} IS NULL`, tieCond)!;
    const vNum = Number(cursor.v);
    return or(sql`${expr} < ${vNum}`, and(sql`${expr} = ${vNum}`, tieCond), sql`${expr} IS NULL`)!;
}

function buildOrderBy(sort: ApplicantFilter["sort"]): SQL[] {
    const expr = getSortSqlExpr(sort);
    const base = [desc(schema.applications.appliedAt), desc(schema.applications.id)];
    return expr ? [sql`${expr} DESC NULLS LAST`, ...base] : base;
}

const APPLICANT_SELECT = {
    id: schema.applications.id,
    challengeId: schema.applications.challengeId,
    studentId: schema.applications.studentId,
    status: schema.applications.status,
    motivation: schema.applications.motivation,
    cvId: schema.applications.cvId,
    cvCopyKey: schema.applications.cvCopyKey,
    cvCopyName: schema.applications.cvCopyName,
    profileSnapshot: schema.applications.profileSnapshot,
    appliedAt: schema.applications.appliedAt,
    shortlistedAt: schema.applications.shortlistedAt,
    submittedAt: schema.applications.submittedAt,
    decidedAt: schema.applications.decidedAt,
    statusReason: schema.applications.statusReason,
    studentName: schema.users.name,
    studentEmail: schema.users.email,
    studentPhone: schema.studentProfiles.phone,
    studentCode: schema.studentProfiles.studentCode,
    majorId: schema.studentProfiles.majorId,
    majorName: schema.majors.name,
    yearOfStudy: schema.studentProfiles.yearOfStudy,
    gpa: schema.studentProfiles.gpa,
    aiScoreVisible: schema.studentProfiles.aiScoreVisible,
    fitScore: schema.matchScores.fitScore,
    potentialScore: schema.matchScores.potentialScore,
    workScore: schema.results.total,
    rank: schema.results.rank,
};

type ApplicantRow = Awaited<ReturnType<typeof fetchApplicantRows>>[number];

async function fetchApplicantRows(filter: ApplicantFilter, conds: SQL[]) {
    return db
        .select(APPLICANT_SELECT)
        .from(schema.applications)
        .innerJoin(schema.studentProfiles, eq(schema.applications.studentId, schema.studentProfiles.id))
        .innerJoin(schema.users, eq(schema.studentProfiles.userId, schema.users.id))
        .leftJoin(schema.majors, eq(schema.studentProfiles.majorId, schema.majors.id))
        .leftJoin(
            schema.matchScores,
            and(eq(schema.matchScores.applicationId, schema.applications.id), eq(schema.matchScores.kind, "SNAPSHOT")),
        )
        .leftJoin(schema.results, eq(schema.results.applicationId, schema.applications.id))
        .where(and(...conds))
        .orderBy(...buildOrderBy(filter.sort))
        .limit(filter.limit + 1);
}

function extractSortValue(sort: ApplicantFilter["sort"], row: ApplicantRow): string | number | null {
    if (sort === "fit") return row.aiScoreVisible ? row.fitScore : null;
    if (sort === "potential") return row.aiScoreVisible ? row.potentialScore : null;
    if (sort === "workScore") return row.workScore !== null ? Number(row.workScore) : null;
    if (sort === "gpa") return row.gpa !== null ? Number(row.gpa) : null;
    return row.appliedAt.toISOString();
}

function formatApplicantItem(row: ApplicantRow): Record<string, unknown> {
    const showContact = canSeeApplicantContact({ status: row.status, shortlistedAt: row.shortlistedAt });
    return {
        id: row.id,
        challengeId: row.challengeId,
        studentId: row.studentId,
        status: row.status,
        motivation: row.motivation,
        cvId: row.cvId,
        cvCopyKey: row.cvCopyKey,
        cvCopyName: row.cvCopyName,
        profileSnapshot: row.profileSnapshot,
        appliedAt: row.appliedAt,
        shortlistedAt: row.shortlistedAt,
        submittedAt: row.submittedAt,
        decidedAt: row.decidedAt,
        statusReason: row.statusReason,
        student: {
            id: row.studentId,
            fullName: row.studentName,
            studentCode: row.studentCode,
            majorId: row.majorId,
            majorName: row.majorName,
            yearOfStudy: row.yearOfStudy,
            gpa: row.gpa,
            email: showContact ? row.studentEmail : null,
            phone: showContact ? row.studentPhone : null,
            aiScoreVisible: row.aiScoreVisible,
        },
        fitScore: row.aiScoreVisible ? row.fitScore : null,
        potentialScore: row.aiScoreVisible ? row.potentialScore : null,
        workScore: row.workScore !== null ? Number(row.workScore) : null,
        rank: row.rank,
    };
}

/** Doanh nghiệp xem danh sách ứng viên của bài toán mình, có lọc, sắp xếp và phân trang cursor. */
export async function listApplicants(
    actor: Actor,
    challengeId: string,
    rawFilter: ApplicantFilter,
): Promise<Page<Record<string, unknown>>> {
    const parsed = applicantFilterSchema.safeParse(rawFilter ?? {});
    if (!parsed.success) throw new AppError("VALIDATION", "Bộ lọc ứng viên không hợp lệ");
    const filter = parsed.data;
    const [challenge] = await db
        .select({ id: schema.challenges.id, companyId: schema.challenges.companyId })
        .from(schema.challenges)
        .where(eq(schema.challenges.id, challengeId))
        .limit(1);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    assertCompanyChallengeMember(actor, challenge.companyId);

    const conds = buildFilterConditions(challengeId, filter);
    if (filter.cursor) conds.push(buildCursorCondition(filter.sort, decodeCursor(filter.cursor)));

    const rows = await fetchApplicantRows(filter, conds);
    const hasMore = rows.length > filter.limit;
    const sliced = hasMore ? rows.slice(0, filter.limit) : rows;
    const last = sliced[sliced.length - 1];
    const nextCursor = hasMore && last
        ? encodeCursor({ v: extractSortValue(filter.sort, last), a: last.appliedAt.toISOString(), id: last.id })
        : null;
    return { items: sliced.map(formatApplicantItem), nextCursor };
}

const STUDENT_APP_SELECT = {
    id: schema.applications.id,
    challengeId: schema.applications.challengeId,
    status: schema.applications.status,
    appliedAt: schema.applications.appliedAt,
    shortlistedAt: schema.applications.shortlistedAt,
    submittedAt: schema.applications.submittedAt,
    decidedAt: schema.applications.decidedAt,
    statusReason: schema.applications.statusReason,
    challengeTitle: schema.challenges.title,
    challengeStatus: schema.challenges.status,
    applyDeadline: schema.challenges.applyDeadline,
    submitDeadline: schema.challenges.submitDeadline,
    companyId: schema.companies.id,
    companyName: schema.companies.name,
    companyLogoUrl: schema.companies.logoUrl,
    resultTotal: schema.results.total,
    resultRank: schema.results.rank,
    resultPublishedAt: schema.results.publishedAt,
};

/** Sinh viên xem danh sách đơn ứng tuyển của chính mình. */
export async function listStudentApplications(actor: Actor): Promise<Record<string, unknown>[]> {
    const studentId = assertStudentActor(actor);
    const rows = await db
        .select(STUDENT_APP_SELECT)
        .from(schema.applications)
        .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
        .innerJoin(schema.companies, eq(schema.challenges.companyId, schema.companies.id))
        .leftJoin(schema.results, eq(schema.results.applicationId, schema.applications.id))
        .where(eq(schema.applications.studentId, studentId))
        .orderBy(desc(schema.applications.appliedAt));

    return rows.map((r) => ({
        id: r.id,
        challengeId: r.challengeId,
        status: r.status,
        appliedAt: r.appliedAt,
        shortlistedAt: r.shortlistedAt,
        submittedAt: r.submittedAt,
        decidedAt: r.decidedAt,
        statusReason: r.statusReason,
        challenge: {
            id: r.challengeId,
            title: r.challengeTitle,
            status: r.challengeStatus,
            applyDeadline: r.applyDeadline,
            submitDeadline: r.submitDeadline,
            company: { id: r.companyId, name: r.companyName, logoUrl: r.companyLogoUrl },
        },
        result: r.resultPublishedAt
            ? { total: r.resultTotal !== null ? Number(r.resultTotal) : null, rank: r.resultRank, publishedAt: r.resultPublishedAt }
            : null,
    }));
}

const DETAIL_SELECT = {
    id: schema.applications.id,
    challengeId: schema.applications.challengeId,
    studentId: schema.applications.studentId,
    status: schema.applications.status,
    motivation: schema.applications.motivation,
    cvId: schema.applications.cvId,
    cvCopyKey: schema.applications.cvCopyKey,
    cvCopyName: schema.applications.cvCopyName,
    profileSnapshot: schema.applications.profileSnapshot,
    retainConsent: schema.applications.retainConsent,
    appliedAt: schema.applications.appliedAt,
    shortlistedAt: schema.applications.shortlistedAt,
    submittedAt: schema.applications.submittedAt,
    decidedAt: schema.applications.decidedAt,
    statusReason: schema.applications.statusReason,
    purgedAt: schema.applications.purgedAt,
    challengeCompanyId: schema.challenges.companyId,
    challengeTitle: schema.challenges.title,
    challengeStatus: schema.challenges.status,
    companyName: schema.companies.name,
    studentName: schema.users.name,
    studentEmail: schema.users.email,
    studentPhone: schema.studentProfiles.phone,
    aiScoreVisible: schema.studentProfiles.aiScoreVisible,
    fitScore: schema.matchScores.fitScore,
    potentialScore: schema.matchScores.potentialScore,
};

async function loadApplicationDetailRow(applicationId: string) {
    const [row] = await db
        .select(DETAIL_SELECT)
        .from(schema.applications)
        .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
        .innerJoin(schema.companies, eq(schema.challenges.companyId, schema.companies.id))
        .innerJoin(schema.studentProfiles, eq(schema.applications.studentId, schema.studentProfiles.id))
        .innerJoin(schema.users, eq(schema.studentProfiles.userId, schema.users.id))
        .leftJoin(
            schema.matchScores,
            and(eq(schema.matchScores.applicationId, schema.applications.id), eq(schema.matchScores.kind, "SNAPSHOT")),
        )
        .where(eq(schema.applications.id, applicationId))
        .limit(1);
    return row;
}

function formatDetailResponse(
    row: NonNullable<Awaited<ReturnType<typeof loadApplicationDetailRow>>>,
    history: { id: string; fromStatus: ApplicationStatus | null; toStatus: ApplicationStatus; reason: string | null; createdAt: Date }[],
    viewer: "STUDENT" | "COMPANY" | "SCHOOL",
): Record<string, unknown> {
    const showContact = viewer !== "COMPANY" || canSeeApplicantContact({ status: row.status, shortlistedAt: row.shortlistedAt });
    const showAi = viewer !== "COMPANY" || row.aiScoreVisible;
    return {
        id: row.id,
        challengeId: row.challengeId,
        studentId: row.studentId,
        status: row.status,
        motivation: row.motivation,
        cvId: row.cvId,
        cvCopyKey: row.cvCopyKey,
        cvCopyName: row.cvCopyName,
        profileSnapshot: row.profileSnapshot,
        retainConsent: row.retainConsent,
        appliedAt: row.appliedAt,
        shortlistedAt: row.shortlistedAt,
        submittedAt: row.submittedAt,
        decidedAt: row.decidedAt,
        statusReason: row.statusReason,
        challenge: { id: row.challengeId, title: row.challengeTitle, status: row.challengeStatus, companyName: row.companyName },
        student: {
            id: row.studentId,
            fullName: row.studentName,
            email: showContact ? row.studentEmail : null,
            phone: showContact ? row.studentPhone : null,
        },
        fitScore: showAi ? row.fitScore : null,
        potentialScore: showAi ? row.potentialScore : null,
        statusHistory: history,
    };
}

/** Xem chi tiết một đơn ứng tuyển theo quyền của actor (chặn IDOR, che liên hệ khi chưa SHORTLISTED). */
export async function getApplicationDetail(actor: Actor, applicationId: string): Promise<Record<string, unknown>> {
    const row = await loadApplicationDetailRow(applicationId);
    if (!row) throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
    const viewer = assertApplicationDetailAccess(actor, row, row.challengeCompanyId);
    const history = await db
        .select({
            id: schema.applicationStatusHistory.id,
            fromStatus: schema.applicationStatusHistory.fromStatus,
            toStatus: schema.applicationStatusHistory.toStatus,
            reason: schema.applicationStatusHistory.reason,
            createdAt: schema.applicationStatusHistory.createdAt,
        })
        .from(schema.applicationStatusHistory)
        .where(eq(schema.applicationStatusHistory.applicationId, applicationId))
        .orderBy(asc(schema.applicationStatusHistory.createdAt));

    return formatDetailResponse(row, history, viewer);
}

/** Đếm số đơn đang giữ suất làm bài cho một bài toán. */
export async function countHoldingSlots(challengeId: string): Promise<number> {
    const [row] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.applications)
        .where(
            and(
                eq(schema.applications.challengeId, challengeId),
                sql`${schema.applications.shortlistedAt} IS NOT NULL`,
                sql`${schema.applications.status} <> 'WITHDRAWN'`,
            ),
        );
    return row?.n ?? 0;
}
