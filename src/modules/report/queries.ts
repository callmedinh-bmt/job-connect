import { and, asc, desc, eq, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { Actor } from "@/lib/session";
import { AppError } from "../common/errors";
import type { Clock, Page } from "../common/types";
import { canViewChallenge } from "../challenge/policy";
import {
    bookmarksQuerySchema,
    companyChallengesQuerySchema,
    companyReportQuerySchema,
    schoolReportQuerySchema,
    type BookmarksQuery,
    type CompanyChallengesQuery,
    type CompanyReportQuery,
    type SchoolReportQuery,
} from "./dto";

const DAY_MS = 86_400_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function round2(n: number): number {
    return Math.round(n * 100) / 100;
}

function resolveCompanyId(actor: Actor, requestedCompanyId?: string): string {
    if (actor.role !== "COMPANY") {
        throw new AppError("FORBIDDEN", "Chỉ doanh nghiệp mới có quyền thực hiện thao tác này");
    }
    if (requestedCompanyId) {
        const m = actor.memberships.find((x) => x.companyId === requestedCompanyId);
        if (!m) throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");
        return m.companyId;
    }
    const primary = actor.memberships[0];
    if (!primary) throw new AppError("FORBIDDEN", "Tài khoản chưa thuộc doanh nghiệp nào");
    return primary.companyId;
}

function parseTermRange(term?: string): { from: Date | null; to: Date | null } {
    if (!term) return { from: null, to: null };
    const m = /^(\d{4})(?:-([123]))?$/.exec(term.trim());
    if (!m) {
        throw new AppError("VALIDATION", "Định dạng học kỳ không hợp lệ (ví dụ: 2026-1, 2026-2, 2026-3 hoặc 2026)");
    }
    const year = Number(m[1]);
    const part = m[2];
    if (!part) {
        return { from: new Date(Date.UTC(year, 0, 1)), to: new Date(Date.UTC(year + 1, 0, 1)) };
    }
    const startMonth = (Number(part) - 1) * 4;
    return { from: new Date(Date.UTC(year, startMonth, 1)), to: new Date(Date.UTC(year, startMonth + 4, 1)) };
}

function formatScoreBins(rows: { bucket: number; count: number }[]) {
    const labels = [
        { bucket: 0, range: "0-2", min: 0, max: 2 },
        { bucket: 1, range: "2-4", min: 2, max: 4 },
        { bucket: 2, range: "4-6", min: 4, max: 6 },
        { bucket: 3, range: "6-8", min: 6, max: 8 },
        { bucket: 4, range: "8-10", min: 8, max: 10 },
    ];
    const map = new Map(rows.map((r) => [Number(r.bucket), Number(r.count)]));
    return labels.map((b) => ({ range: b.range, min: b.min, max: b.max, count: map.get(b.bucket) ?? 0 }));
}

/** Báo cáo doanh nghiệp theo khoảng thời gian: thời gian tuyển, tỷ lệ qua từng vòng, phân bố điểm. */
export async function companyReport(actor: Actor, rawQuery: Partial<CompanyReportQuery> = {}, clock?: Clock) {
    const query = companyReportQuerySchema.parse(rawQuery);
    const companyId = resolveCompanyId(actor, query.companyId);
    const now = clock?.now ?? new Date();
    const to = query.to ?? now;
    const from = query.from ?? new Date(to.getTime() - 90 * DAY_MS);
    if (from.getTime() > to.getTime()) {
        throw new AppError("VALIDATION", "Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc");
    }

    const [stageRes, hiringRes, distRes] = await Promise.all([
        db.execute<{ applied: number; shortlisted: number; submitted: number; graded: number; interview: number; selected: number }>(sql`
            SELECT
                count(*) FILTER (WHERE a.status <> 'WITHDRAWN')::int AS applied,
                count(*) FILTER (WHERE a.shortlisted_at IS NOT NULL AND a.status <> 'WITHDRAWN')::int AS shortlisted,
                count(*) FILTER (WHERE a.submitted_at IS NOT NULL)::int AS submitted,
                count(*) FILTER (WHERE a.status IN ('GRADED', 'INTERVIEW', 'SELECTED', 'NOT_SELECTED'))::int AS graded,
                count(*) FILTER (WHERE EXISTS (SELECT 1 FROM interviews iv WHERE iv.application_id = a.id))::int AS interview,
                count(*) FILTER (WHERE a.status = 'SELECTED')::int AS selected
            FROM applications a
            JOIN challenges c ON c.id = a.challenge_id
            WHERE c.company_id = ${companyId}::uuid AND a.applied_at >= ${from} AND a.applied_at <= ${to}
        `),
        db.execute<{ avg_days: string | null; min_days: string | null; max_days: string | null; sample_size: number }>(sql`
            SELECT
                round(avg(extract(epoch FROM (a.decided_at - a.applied_at)) / 86400.0), 2)::text AS avg_days,
                round(min(extract(epoch FROM (a.decided_at - a.applied_at)) / 86400.0), 2)::text AS min_days,
                round(max(extract(epoch FROM (a.decided_at - a.applied_at)) / 86400.0), 2)::text AS max_days,
                count(*)::int AS sample_size
            FROM applications a
            JOIN challenges c ON c.id = a.challenge_id
            WHERE c.company_id = ${companyId}::uuid
                AND a.status = 'SELECTED'
                AND a.decided_at IS NOT NULL
                AND a.applied_at >= ${from} AND a.applied_at <= ${to}
        `),
        db.execute<{ bucket: number; count: number; avg_score: string | null }>(sql`
            SELECT
                least(4, greatest(0, floor((r.total::numeric) / 2)))::int AS bucket,
                count(*)::int AS count,
                round(avg(r.total::numeric), 2)::text AS avg_score
            FROM results r
            JOIN applications a ON a.id = r.application_id
            JOIN challenges c ON c.id = r.challenge_id
            WHERE c.company_id = ${companyId}::uuid AND a.applied_at >= ${from} AND a.applied_at <= ${to}
            GROUP BY 1
        `),
    ]);

    const s = stageRes.rows[0];
    const applied = Number(s?.applied ?? 0);
    const shortlisted = Number(s?.shortlisted ?? 0);
    const submitted = Number(s?.submitted ?? 0);
    const graded = Number(s?.graded ?? 0);
    const interview = Number(s?.interview ?? 0);
    const selected = Number(s?.selected ?? 0);
    const pct = (num: number, den: number) => (den > 0 ? round2((num / den) * 100) : 0);

    const h = hiringRes.rows[0];
    const totalGraded = distRes.rows.reduce((acc, r) => acc + Number(r.count), 0);
    const weightedAvg = totalGraded > 0
        ? round2(distRes.rows.reduce((acc, r) => acc + Number(r.avg_score ?? 0) * Number(r.count), 0) / totalGraded)
        : null;

    return {
        period: { from, to },
        hiringTime: {
            avgDays: h?.avg_days !== null && h?.avg_days !== undefined ? Number(h.avg_days) : null,
            minDays: h?.min_days !== null && h?.min_days !== undefined ? Number(h.min_days) : null,
            maxDays: h?.max_days !== null && h?.max_days !== undefined ? Number(h.max_days) : null,
            sampleSize: Number(h?.sample_size ?? 0),
        },
        stageConversion: {
            applied,
            shortlisted,
            submitted,
            graded,
            interview,
            selected,
            rates: {
                shortlistRate: pct(shortlisted, applied),
                submissionRate: pct(submitted, shortlisted),
                gradedRate: pct(graded, submitted),
                interviewRate: pct(interview, graded),
                selectionRate: pct(selected, applied),
            },
        },
        scoreDistribution: formatScoreBins(distRes.rows),
        avgScore: weightedAvg,
        totalGraded,
    };
}

function buildSchoolReportFilterSql(q: SchoolReportQuery, range: { from: Date | null; to: Date | null }): SQL {
    const parts: SQL[] = [sql`1 = 1`];
    if (range.from) parts.push(sql`a.applied_at >= ${range.from}`);
    if (range.to) parts.push(sql`a.applied_at < ${range.to}`);
    if (q.facultyId) parts.push(sql`sp.faculty_id = ${q.facultyId}::uuid`);
    if (q.majorId) parts.push(sql`sp.major_id = ${q.majorId}::uuid`);
    if (q.companyId) parts.push(sql`c.company_id = ${q.companyId}::uuid`);
    return sql.join(parts, sql` AND `);
}

/** Báo cáo nhà trường theo học kỳ, khoa, ngành, doanh nghiệp. */
export async function schoolReport(actor: Actor, rawQuery: Partial<SchoolReportQuery> = {}) {
    if (actor.role !== "SCHOOL") {
        throw new AppError("FORBIDDEN", "Chỉ cán bộ nhà trường mới có quyền xem báo cáo này");
    }
    const query = schoolReportQuerySchema.parse(rawQuery);
    const range = parseTermRange(query.term);
    const whereSql = buildSchoolReportFilterSql(query, range);

    const [overviewRes, byFacultyRes, byMajorRes, byCompanyRes, distRes] = await Promise.all([
        db.execute<{
            challenges_count: number; applications_count: number; participating_students: number;
            selected_count: number; decided_count: number; avg_score: string | null;
        }>(sql`
            SELECT
                count(DISTINCT c.id)::int AS challenges_count,
                count(a.id) FILTER (WHERE a.status <> 'WITHDRAWN')::int AS applications_count,
                count(DISTINCT a.student_id) FILTER (WHERE a.status <> 'WITHDRAWN')::int AS participating_students,
                count(a.id) FILTER (WHERE a.status = 'SELECTED')::int AS selected_count,
                count(a.id) FILTER (WHERE a.status IN ('SELECTED', 'NOT_SELECTED'))::int AS decided_count,
                round(avg(r.total::numeric), 2)::text AS avg_score
            FROM applications a
            JOIN challenges c ON c.id = a.challenge_id
            JOIN student_profiles sp ON sp.id = a.student_id
            LEFT JOIN results r ON r.application_id = a.id
            WHERE ${whereSql}
        `),
        db.execute<{ faculty_id: string; faculty_name: string; participating_students: number; applications_count: number; selected_count: number; avg_score: string | null }>(sql`
            SELECT
                f.id AS faculty_id, f.name AS faculty_name,
                count(DISTINCT a.student_id) FILTER (WHERE a.status <> 'WITHDRAWN')::int AS participating_students,
                count(a.id) FILTER (WHERE a.status <> 'WITHDRAWN')::int AS applications_count,
                count(a.id) FILTER (WHERE a.status = 'SELECTED')::int AS selected_count,
                round(avg(r.total::numeric), 2)::text AS avg_score
            FROM applications a
            JOIN challenges c ON c.id = a.challenge_id
            JOIN student_profiles sp ON sp.id = a.student_id
            JOIN faculties f ON f.id = sp.faculty_id
            LEFT JOIN results r ON r.application_id = a.id
            WHERE ${whereSql}
            GROUP BY f.id, f.name
            ORDER BY applications_count DESC, f.name ASC
        `),
        db.execute<{ major_id: string; major_name: string; faculty_id: string; participating_students: number; applications_count: number; selected_count: number; avg_score: string | null }>(sql`
            SELECT
                m.id AS major_id, m.name AS major_name, m.faculty_id,
                count(DISTINCT a.student_id) FILTER (WHERE a.status <> 'WITHDRAWN')::int AS participating_students,
                count(a.id) FILTER (WHERE a.status <> 'WITHDRAWN')::int AS applications_count,
                count(a.id) FILTER (WHERE a.status = 'SELECTED')::int AS selected_count,
                round(avg(r.total::numeric), 2)::text AS avg_score
            FROM applications a
            JOIN challenges c ON c.id = a.challenge_id
            JOIN student_profiles sp ON sp.id = a.student_id
            JOIN majors m ON m.id = sp.major_id
            LEFT JOIN results r ON r.application_id = a.id
            WHERE ${whereSql}
            GROUP BY m.id, m.name, m.faculty_id
            ORDER BY applications_count DESC, m.name ASC
        `),
        db.execute<{ company_id: string; company_name: string; challenges_count: number; applications_count: number; selected_count: number; avg_score: string | null }>(sql`
            SELECT
                co.id AS company_id, co.name AS company_name,
                count(DISTINCT c.id)::int AS challenges_count,
                count(a.id) FILTER (WHERE a.status <> 'WITHDRAWN')::int AS applications_count,
                count(a.id) FILTER (WHERE a.status = 'SELECTED')::int AS selected_count,
                round(avg(r.total::numeric), 2)::text AS avg_score
            FROM applications a
            JOIN challenges c ON c.id = a.challenge_id
            JOIN companies co ON co.id = c.company_id
            JOIN student_profiles sp ON sp.id = a.student_id
            LEFT JOIN results r ON r.application_id = a.id
            WHERE ${whereSql}
            GROUP BY co.id, co.name
            ORDER BY applications_count DESC, co.name ASC
        `),
        db.execute<{ bucket: number; count: number }>(sql`
            SELECT least(4, greatest(0, floor((r.total::numeric) / 2)))::int AS bucket, count(*)::int AS count
            FROM results r
            JOIN applications a ON a.id = r.application_id
            JOIN challenges c ON c.id = a.challenge_id
            JOIN student_profiles sp ON sp.id = a.student_id
            WHERE ${whereSql}
            GROUP BY 1
        `),
    ]);

    const ov = overviewRes.rows[0];
    const selected = Number(ov?.selected_count ?? 0);
    const decided = Number(ov?.decided_count ?? 0);

    return {
        filters: { term: query.term ?? null, from: range.from, to: range.to, facultyId: query.facultyId ?? null, majorId: query.majorId ?? null, companyId: query.companyId ?? null },
        overview: {
            challengesCount: Number(ov?.challenges_count ?? 0),
            applicationsCount: Number(ov?.applications_count ?? 0),
            participatingStudents: Number(ov?.participating_students ?? 0),
            selectedCount: selected,
            selectionRate: decided > 0 ? round2((selected / decided) * 100) : 0,
            avgScore: ov?.avg_score !== null && ov?.avg_score !== undefined ? Number(ov.avg_score) : null,
        },
        byFaculty: byFacultyRes.rows.map((r) => ({
            facultyId: r.faculty_id,
            facultyName: r.faculty_name,
            participatingStudents: Number(r.participating_students),
            applicationsCount: Number(r.applications_count),
            selectedCount: Number(r.selected_count),
            avgScore: r.avg_score !== null ? Number(r.avg_score) : null,
        })),
        byMajor: byMajorRes.rows.map((r) => ({
            majorId: r.major_id,
            majorName: r.major_name,
            facultyId: r.faculty_id,
            participatingStudents: Number(r.participating_students),
            applicationsCount: Number(r.applications_count),
            selectedCount: Number(r.selected_count),
            avgScore: r.avg_score !== null ? Number(r.avg_score) : null,
        })),
        byCompany: byCompanyRes.rows.map((r) => ({
            companyId: r.company_id,
            companyName: r.company_name,
            challengesCount: Number(r.challenges_count),
            applicationsCount: Number(r.applications_count),
            selectedCount: Number(r.selected_count),
            avgScore: r.avg_score !== null ? Number(r.avg_score) : null,
        })),
        scoreDistribution: formatScoreBins(distRes.rows),
    };
}

/** Danh sách bài toán của doanh nghiệp (phân trang cursor theo createdAt giảm dần). */
export async function listCompanyChallenges(
    actor: Actor,
    rawQuery: Partial<CompanyChallengesQuery> = {},
): Promise<Page<Record<string, unknown>>> {
    const companyId = resolveCompanyId(actor);
    const query = companyChallengesQuerySchema.parse(rawQuery);
    const conds: SQL[] = [eq(schema.challenges.companyId, companyId)];

    if (query.status) conds.push(eq(schema.challenges.status, query.status));
    if (query.q) {
        const pattern = `%${query.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
        conds.push(sql`f_unaccent(lower(${schema.challenges.title})) ILIKE f_unaccent(lower(${pattern})) ESCAPE '\\'`);
    }
    if (query.cursor) {
        const dt = new Date(query.cursor);
        if (Number.isNaN(dt.getTime())) throw new AppError("VALIDATION", "Con trỏ phân trang không hợp lệ");
        conds.push(lt(schema.challenges.createdAt, dt));
    }

    const rows = await db
        .select({
            id: schema.challenges.id,
            title: schema.challenges.title,
            status: schema.challenges.status,
            field: schema.challenges.field,
            workMode: schema.challenges.workMode,
            estimatedHours: schema.challenges.estimatedHours,
            candidateSlots: schema.challenges.candidateSlots,
            positions: schema.challenges.positions,
            applyDeadline: schema.challenges.applyDeadline,
            submitDeadline: schema.challenges.submitDeadline,
            resultsDueAt: schema.challenges.resultsDueAt,
            resultsPublishedAt: schema.challenges.resultsPublishedAt,
            createdAt: schema.challenges.createdAt,
            applicationsCount: sql<number>`(SELECT count(*)::int FROM applications a WHERE a.challenge_id = ${schema.challenges.id} AND a.status <> 'WITHDRAWN')`,
        })
        .from(schema.challenges)
        .where(and(...conds))
        .orderBy(desc(schema.challenges.createdAt))
        .limit(query.limit + 1);

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    return { items, nextCursor: hasMore ? items[items.length - 1]!.createdAt.toISOString() : null };
}

/** Danh sách hỏi đáp công khai của bài toán (kiểm tra quyền xem bài toán). */
export async function listChallengeQuestions(actor: Actor | null, challengeId: string) {
    if (!UUID_RE.test(challengeId)) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    const [ch] = await db
        .select({ id: schema.challenges.id, status: schema.challenges.status, companyId: schema.challenges.companyId })
        .from(schema.challenges)
        .where(eq(schema.challenges.id, challengeId))
        .limit(1);
    if (!ch || !canViewChallenge(actor, ch)) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");

    return db
        .select({
            id: schema.challengeQuestions.id,
            question: schema.challengeQuestions.question,
            answer: schema.challengeQuestions.answer,
            answeredAt: schema.challengeQuestions.answeredAt,
            createdAt: schema.challengeQuestions.createdAt,
            askerName: schema.users.name,
        })
        .from(schema.challengeQuestions)
        .innerJoin(schema.users, eq(schema.challengeQuestions.askerId, schema.users.id))
        .where(eq(schema.challengeQuestions.challengeId, challengeId))
        .orderBy(asc(schema.challengeQuestions.createdAt));
}

/** Danh sách bài toán đã lưu của người dùng hiện tại (phân trang cursor theo thời điểm lưu). */
export async function listBookmarks(actor: Actor, rawQuery: Partial<BookmarksQuery> = {}): Promise<Page<Record<string, unknown>>> {
    const query = bookmarksQuerySchema.parse(rawQuery);
    const conds: SQL[] = [eq(schema.bookmarks.userId, actor.id)];
    if (query.cursor) {
        const dt = new Date(query.cursor);
        if (Number.isNaN(dt.getTime())) throw new AppError("VALIDATION", "Con trỏ phân trang không hợp lệ");
        conds.push(lt(schema.bookmarks.createdAt, dt));
    }

    const rows = await db
        .select({
            challengeId: schema.challenges.id,
            title: schema.challenges.title,
            summary: schema.challenges.summary,
            status: schema.challenges.status,
            field: schema.challenges.field,
            workMode: schema.challenges.workMode,
            location: schema.challenges.location,
            estimatedHours: schema.challenges.estimatedHours,
            applyDeadline: schema.challenges.applyDeadline,
            companyId: schema.companies.id,
            companyName: schema.companies.name,
            companyLogoUrl: schema.companies.logoUrl,
            bookmarkedAt: schema.bookmarks.createdAt,
        })
        .from(schema.bookmarks)
        .innerJoin(schema.challenges, eq(schema.bookmarks.challengeId, schema.challenges.id))
        .innerJoin(schema.companies, eq(schema.challenges.companyId, schema.companies.id))
        .where(and(...conds, or(eq(schema.challenges.status, "OPEN"), ne(schema.challenges.status, "DRAFT"))))
        .orderBy(desc(schema.bookmarks.createdAt))
        .limit(query.limit + 1);

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    return { items, nextCursor: hasMore ? items[items.length - 1]!.bookmarkedAt.toISOString() : null };
}
