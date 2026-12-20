import { and, desc, eq, gte, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { moduleLogger } from "@/lib/logger";
import { cached } from "@/lib/redis";
import type { Actor } from "@/lib/session";
import { APPLICATION_STATUS, type ApplicationStatus } from "../common/enums";
import { AppError } from "../common/errors";
import type { Clock } from "../common/types";
import { listInterviewsForStudent } from "../interview/service";
import { recommendChallengesForStudent } from "../matching/service";
import type { RecommendationItem } from "../matching/queries";
import { computeCompletenessBreakdown } from "../student/completeness";

const log = moduleLogger("report.dashboards");
const DAY_MS = 86_400_000;
const DASH_TTL_SECONDS = 60;

function periodBounds(now: Date) {
    const start30 = new Date(now.getTime() - 30 * DAY_MS);
    const start60 = new Date(now.getTime() - 60 * DAY_MS);
    return { start30, start60 };
}

function round2(n: number): number {
    return Math.round(n * 100) / 100;
}

function resolveCompanyId(actor: Actor, requestedCompanyId?: string): string {
    if (actor.role !== "COMPANY") {
        throw new AppError("FORBIDDEN", "Chỉ doanh nghiệp mới có quyền xem bảng điều khiển này");
    }
    if (requestedCompanyId) {
        const found = actor.memberships.find((m) => m.companyId === requestedCompanyId);
        if (!found) throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");
        return found.companyId;
    }
    const primary = actor.memberships[0];
    if (!primary) throw new AppError("FORBIDDEN", "Tài khoản chưa thuộc doanh nghiệp nào");
    return primary.companyId;
}

async function loadStudentProfileProgress(studentId: string) {
    const [[profile], [skillCount], [projCount], [cvCount]] = await Promise.all([
        db.select().from(schema.studentProfiles).where(eq(schema.studentProfiles.id, studentId)).limit(1),
        db.select({ n: sql<number>`count(*)::int` }).from(schema.studentSkills).where(eq(schema.studentSkills.studentId, studentId)),
        db.select({ n: sql<number>`count(*)::int` }).from(schema.studentProjects).where(eq(schema.studentProjects.studentId, studentId)),
        db.select({ n: sql<number>`count(*)::int` }).from(schema.studentCvs).where(eq(schema.studentCvs.studentId, studentId)),
    ]);
    const breakdown = computeCompletenessBreakdown({
        headline: profile?.headline,
        bio: profile?.bio,
        phone: profile?.phone,
        studentCode: profile?.studentCode,
        facultyId: profile?.facultyId,
        majorId: profile?.majorId,
        yearOfStudy: profile?.yearOfStudy,
        goal: profile?.goal,
        skillsCount: skillCount?.n ?? 0,
        projectsCount: projCount?.n ?? 0,
        cvsCount: cvCount?.n ?? 0,
        githubUrl: profile?.githubUrl,
    });
    return {
        completeness: breakdown.score,
        parts: breakdown.parts,
        missing: breakdown.missing,
        verified: Boolean(profile?.verifiedAt),
    };
}

async function loadStudentMissingSkills(userId: string, studentId: string) {
    const res = await db.execute<{ skill_id: string; name: string; category: string; demand_count: number }>(sql`
        WITH interested AS (
            SELECT challenge_id FROM applications WHERE student_id = ${studentId}::uuid
            UNION
            SELECT challenge_id FROM bookmarks WHERE user_id = ${userId}::uuid
        )
        SELECT s.id AS skill_id, s.name, s.category, count(DISTINCT cs.challenge_id)::int AS demand_count
        FROM interested i
        JOIN challenge_skills cs ON cs.challenge_id = i.challenge_id
        JOIN skills s ON s.id = cs.skill_id
        WHERE NOT EXISTS (
            SELECT 1 FROM student_skills ss
            WHERE ss.student_id = ${studentId}::uuid AND ss.skill_id = cs.skill_id
        )
        GROUP BY s.id, s.name, s.category
        ORDER BY demand_count DESC, s.name ASC
        LIMIT 5
    `);
    return res.rows.map((r) => ({
        skillId: r.skill_id,
        name: r.name,
        category: r.category,
        demandCount: Number(r.demand_count),
    }));
}

async function loadStudentScoresByCategory(studentId: string) {
    const res = await db.execute<{ category: string; avg_score: string; count: number }>(sql`
        SELECT
            coalesce(elem->>'category', 'Chung') AS category,
            round(avg((elem->>'avg')::numeric), 2)::text AS avg_score,
            count(*)::int AS count
        FROM results r
        JOIN applications a ON a.id = r.application_id
        CROSS JOIN LATERAL jsonb_array_elements(r.breakdown) AS elem
        WHERE a.student_id = ${studentId}::uuid AND r.published_at IS NOT NULL
        GROUP BY coalesce(elem->>'category', 'Chung')
        ORDER BY avg((elem->>'avg')::numeric) DESC
    `);
    return res.rows.map((r) => ({
        category: r.category,
        avgScore: Number(r.avg_score),
        count: Number(r.count),
    }));
}

async function loadStudentRecommendationsSafe(actor: Actor): Promise<RecommendationItem[]> {
    try {
        const res = await recommendChallengesForStudent(actor, 5);
        return res.items;
    } catch (e) {
        log.warn({ userId: actor.id, err: (e as Error).message }, "recommendChallengesForStudent failed, returning empty list");
        return [];
    }
}

async function buildStudentDashboard(actor: Actor, now: Date) {
    const studentId = actor.studentId!;
    const { start30, start60 } = periodBounds(now);

    const [profile, statusRows, periodApps, deadlineRows, recommendations, missingSkills, scoresByCategory, upcomingInterviews, activityRows] = await Promise.all([
        loadStudentProfileProgress(studentId),
        db
            .select({ status: schema.applications.status, count: sql<number>`count(*)::int` })
            .from(schema.applications)
            .where(eq(schema.applications.studentId, studentId))
            .groupBy(schema.applications.status),
        db.execute<{ current_30d: number; previous_30d: number; published_cur: number; published_prev: number }>(sql`
            SELECT
                count(*) FILTER (WHERE a.applied_at >= ${start30} AND a.applied_at <= ${now})::int AS current_30d,
                count(*) FILTER (WHERE a.applied_at >= ${start60} AND a.applied_at < ${start30})::int AS previous_30d,
                count(r.id) FILTER (WHERE r.published_at >= ${start30} AND r.published_at <= ${now})::int AS published_cur,
                count(r.id) FILTER (WHERE r.published_at >= ${start60} AND r.published_at < ${start30})::int AS published_prev
            FROM applications a
            LEFT JOIN results r ON r.application_id = a.id
            WHERE a.student_id = ${studentId}::uuid
        `),
        db
            .select({
                applicationId: schema.applications.id,
                challengeId: schema.challenges.id,
                challengeTitle: schema.challenges.title,
                companyName: schema.companies.name,
                status: schema.applications.status,
                submitDeadline: schema.challenges.submitDeadline,
            })
            .from(schema.applications)
            .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
            .innerJoin(schema.companies, eq(schema.challenges.companyId, schema.companies.id))
            .where(
                and(
                    eq(schema.applications.studentId, studentId),
                    inArray(schema.applications.status, ["SHORTLISTED", "SUBMITTED"]),
                    gte(schema.challenges.submitDeadline, now),
                ),
            )
            .orderBy(schema.challenges.submitDeadline)
            .limit(5),
        loadStudentRecommendationsSafe(actor),
        loadStudentMissingSkills(actor.id, studentId),
        loadStudentScoresByCategory(studentId),
        listInterviewsForStudent(actor, { upcomingOnly: true, clock: { now } }),
        db
            .select({
                id: schema.applicationStatusHistory.id,
                applicationId: schema.applicationStatusHistory.applicationId,
                challengeId: schema.challenges.id,
                challengeTitle: schema.challenges.title,
                fromStatus: schema.applicationStatusHistory.fromStatus,
                toStatus: schema.applicationStatusHistory.toStatus,
                reason: schema.applicationStatusHistory.reason,
                createdAt: schema.applicationStatusHistory.createdAt,
            })
            .from(schema.applicationStatusHistory)
            .innerJoin(schema.applications, eq(schema.applicationStatusHistory.applicationId, schema.applications.id))
            .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
            .where(eq(schema.applications.studentId, studentId))
            .orderBy(desc(schema.applicationStatusHistory.createdAt))
            .limit(10),
    ]);

    const byStatus = Object.fromEntries(APPLICATION_STATUS.map((s) => [s, 0])) as Record<ApplicationStatus, number>;
    let totalApps = 0;
    for (const row of statusRows) {
        byStatus[row.status] = row.count;
        totalApps += row.count;
    }
    const p = periodApps.rows[0];
    const nearestDeadlines = deadlineRows.map((d) => ({
        ...d,
        hoursLeft: d.submitDeadline ? Math.max(0, Math.round((d.submitDeadline.getTime() - now.getTime()) / 3_600_000)) : null,
    }));

    return {
        profile,
        applications: {
            total: totalApps,
            byStatus,
            current30d: Number(p?.current_30d ?? 0),
            previous30d: Number(p?.previous_30d ?? 0),
        },
        publishedResults: {
            current30d: Number(p?.published_cur ?? 0),
            previous30d: Number(p?.published_prev ?? 0),
        },
        nearestDeadlines,
        recommendations,
        missingSkills,
        scoresByCategory,
        upcomingInterviews,
        recentActivity: activityRows,
    };
}

/** Bảng điều khiển tổng quan cho Sinh viên (cache 60s, Redis lỗi vẫn chạy). */
export async function studentDashboard(actor: Actor, clock?: Clock) {
    if (actor.role !== "STUDENT" || !actor.studentId) {
        throw new AppError("FORBIDDEN", "Chỉ sinh viên mới có quyền xem bảng điều khiển này");
    }
    const now = clock?.now ?? new Date();
    return cached(`dash:STUDENT:${actor.id}`, DASH_TTL_SECONDS, () => buildStudentDashboard(actor, now));
}

async function loadCompanyFunnelAndDaily(companyId: string, now: Date) {
    const { start30, start60 } = periodBounds(now);
    const [funnelRes, dailyRes] = await Promise.all([
        db.execute<{
            applied: number; shortlisted: number; submitted: number; graded: number; selected: number;
            cur_applied: number; cur_shortlisted: number; cur_submitted: number; cur_graded: number; cur_selected: number;
            prev_applied: number; prev_shortlisted: number; prev_submitted: number; prev_graded: number; prev_selected: number;
        }>(sql`
            SELECT
                count(*) FILTER (WHERE a.status <> 'WITHDRAWN')::int AS applied,
                count(*) FILTER (WHERE a.shortlisted_at IS NOT NULL AND a.status <> 'WITHDRAWN')::int AS shortlisted,
                count(*) FILTER (WHERE a.submitted_at IS NOT NULL)::int AS submitted,
                count(*) FILTER (WHERE a.status IN ('GRADED', 'INTERVIEW', 'SELECTED', 'NOT_SELECTED'))::int AS graded,
                count(*) FILTER (WHERE a.status = 'SELECTED')::int AS selected,
                count(*) FILTER (WHERE a.status <> 'WITHDRAWN' AND a.applied_at >= ${start30} AND a.applied_at <= ${now})::int AS cur_applied,
                count(*) FILTER (WHERE a.shortlisted_at IS NOT NULL AND a.status <> 'WITHDRAWN' AND a.applied_at >= ${start30} AND a.applied_at <= ${now})::int AS cur_shortlisted,
                count(*) FILTER (WHERE a.submitted_at IS NOT NULL AND a.applied_at >= ${start30} AND a.applied_at <= ${now})::int AS cur_submitted,
                count(*) FILTER (WHERE a.status IN ('GRADED', 'INTERVIEW', 'SELECTED', 'NOT_SELECTED') AND a.applied_at >= ${start30} AND a.applied_at <= ${now})::int AS cur_graded,
                count(*) FILTER (WHERE a.status = 'SELECTED' AND a.applied_at >= ${start30} AND a.applied_at <= ${now})::int AS cur_selected,
                count(*) FILTER (WHERE a.status <> 'WITHDRAWN' AND a.applied_at >= ${start60} AND a.applied_at < ${start30})::int AS prev_applied,
                count(*) FILTER (WHERE a.shortlisted_at IS NOT NULL AND a.status <> 'WITHDRAWN' AND a.applied_at >= ${start60} AND a.applied_at < ${start30})::int AS prev_shortlisted,
                count(*) FILTER (WHERE a.submitted_at IS NOT NULL AND a.applied_at >= ${start60} AND a.applied_at < ${start30})::int AS prev_submitted,
                count(*) FILTER (WHERE a.status IN ('GRADED', 'INTERVIEW', 'SELECTED', 'NOT_SELECTED') AND a.applied_at >= ${start60} AND a.applied_at < ${start30})::int AS prev_graded,
                count(*) FILTER (WHERE a.status = 'SELECTED' AND a.applied_at >= ${start60} AND a.applied_at < ${start30})::int AS prev_selected
            FROM applications a
            JOIN challenges c ON c.id = a.challenge_id
            WHERE c.company_id = ${companyId}::uuid
        `),
        db.execute<{ day: string; count: number }>(sql`
            WITH days AS (
                SELECT generate_series(
                    date_trunc('day', ${now}::timestamptz) - interval '29 days',
                    date_trunc('day', ${now}::timestamptz),
                    interval '1 day'
                ) AS d
            )
            SELECT to_char(days.d, 'YYYY-MM-DD') AS day, count(a.id)::int AS count
            FROM days
            LEFT JOIN applications a ON date_trunc('day', a.applied_at) = days.d
                AND a.challenge_id IN (SELECT id FROM challenges WHERE company_id = ${companyId}::uuid)
            GROUP BY days.d
            ORDER BY days.d ASC
        `),
    ]);
    const f = funnelRes.rows[0];
    return {
        funnel: {
            applied: Number(f?.applied ?? 0),
            shortlisted: Number(f?.shortlisted ?? 0),
            submitted: Number(f?.submitted ?? 0),
            graded: Number(f?.graded ?? 0),
            selected: Number(f?.selected ?? 0),
            current30d: {
                applied: Number(f?.cur_applied ?? 0),
                shortlisted: Number(f?.cur_shortlisted ?? 0),
                submitted: Number(f?.cur_submitted ?? 0),
                graded: Number(f?.cur_graded ?? 0),
                selected: Number(f?.cur_selected ?? 0),
            },
            previous30d: {
                applied: Number(f?.prev_applied ?? 0),
                shortlisted: Number(f?.prev_shortlisted ?? 0),
                submitted: Number(f?.prev_submitted ?? 0),
                graded: Number(f?.prev_graded ?? 0),
                selected: Number(f?.prev_selected ?? 0),
            },
        },
        dailyApplications: dailyRes.rows.map((r) => ({ date: r.day, count: Number(r.count) })),
    };
}

async function loadCompanyComparisonAndDeadlines(companyId: string, now: Date) {
    const [comparisonRes, pendingGradingRows, deadlineRows, openAppeals, rescheduleInterviews, changesRequested] = await Promise.all([
        db.execute<{
            challenge_id: string; title: string; status: string;
            applications_count: number; shortlisted_count: number; submitted_count: number; selected_count: number;
            avg_score: string | null; avg_hiring_days: string | null;
        }>(sql`
            SELECT
                c.id AS challenge_id, c.title, c.status,
                count(a.id) FILTER (WHERE a.status <> 'WITHDRAWN')::int AS applications_count,
                count(a.id) FILTER (WHERE a.shortlisted_at IS NOT NULL AND a.status <> 'WITHDRAWN')::int AS shortlisted_count,
                count(a.id) FILTER (WHERE a.submitted_at IS NOT NULL)::int AS submitted_count,
                count(a.id) FILTER (WHERE a.status = 'SELECTED')::int AS selected_count,
                round(avg(r.total::numeric), 2)::text AS avg_score,
                round(avg(extract(epoch FROM (a.decided_at - a.applied_at)) / 86400.0) FILTER (WHERE a.status = 'SELECTED' AND a.decided_at IS NOT NULL), 1)::text AS avg_hiring_days
            FROM challenges c
            LEFT JOIN applications a ON a.challenge_id = c.id
            LEFT JOIN results r ON r.application_id = a.id
            WHERE c.company_id = ${companyId}::uuid
            GROUP BY c.id, c.title, c.status, c.created_at
            ORDER BY c.created_at DESC
            LIMIT 20
        `),
        db.execute<{ challenge_id: string; challenge_title: string; pending_count: number }>(sql`
            SELECT c.id AS challenge_id, c.title AS challenge_title, count(a.id)::int AS pending_count
            FROM applications a
            JOIN challenges c ON c.id = a.challenge_id
            LEFT JOIN results r ON r.application_id = a.id
            WHERE c.company_id = ${companyId}::uuid AND a.status = 'SUBMITTED' AND r.id IS NULL
            GROUP BY c.id, c.title
            ORDER BY pending_count DESC
        `),
        db
            .select({
                challengeId: schema.challenges.id,
                title: schema.challenges.title,
                resultsDueAt: schema.challenges.resultsDueAt,
            })
            .from(schema.challenges)
            .where(
                and(
                    eq(schema.challenges.companyId, companyId),
                    eq(schema.challenges.status, "GRADING"),
                    isNull(schema.challenges.resultsPublishedAt),
                ),
            )
            .orderBy(schema.challenges.resultsDueAt),
        db
            .select({ id: schema.appeals.id, challengeId: schema.appeals.challengeId, title: schema.challenges.title, createdAt: schema.appeals.createdAt })
            .from(schema.appeals)
            .innerJoin(schema.challenges, eq(schema.appeals.challengeId, schema.challenges.id))
            .where(and(eq(schema.challenges.companyId, companyId), eq(schema.appeals.status, "OPEN")))
            .limit(10),
        db
            .select({ id: schema.interviews.id, challengeId: schema.challenges.id, title: schema.challenges.title, scheduledAt: schema.interviews.scheduledAt })
            .from(schema.interviews)
            .innerJoin(schema.applications, eq(schema.interviews.applicationId, schema.applications.id))
            .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
            .where(and(eq(schema.challenges.companyId, companyId), eq(schema.interviews.status, "RESCHEDULE_REQUESTED")))
            .limit(10),
        db
            .select({ id: schema.challenges.id, title: schema.challenges.title, updatedAt: schema.challenges.updatedAt })
            .from(schema.challenges)
            .where(and(eq(schema.challenges.companyId, companyId), eq(schema.challenges.status, "CHANGES_REQUESTED")))
            .limit(10),
    ]);

    const challengeComparison = comparisonRes.rows.map((r) => {
        const shortlisted = Number(r.shortlisted_count);
        const submitted = Number(r.submitted_count);
        return {
            challengeId: r.challenge_id,
            title: r.title,
            status: r.status,
            applicationsCount: Number(r.applications_count),
            shortlistedCount: shortlisted,
            submittedCount: submitted,
            selectedCount: Number(r.selected_count),
            submissionRate: shortlisted > 0 ? round2((submitted / shortlisted) * 100) : 0,
            avgScore: r.avg_score !== null ? Number(r.avg_score) : null,
            avgHiringDays: r.avg_hiring_days !== null ? Number(r.avg_hiring_days) : null,
        };
    });

    const resultDeadlines = deadlineRows.map((d) => {
        const hoursLeft = d.resultsDueAt ? Math.round((d.resultsDueAt.getTime() - now.getTime()) / 3_600_000) : null;
        const daysLeft = hoursLeft !== null ? round2(hoursLeft / 24) : null;
        const overdue = hoursLeft !== null && hoursLeft < 0;
        const warning = hoursLeft !== null && hoursLeft <= 72;
        return { challengeId: d.challengeId, title: d.title, resultsDueAt: d.resultsDueAt, hoursLeft, daysLeft, overdue, warning };
    });

    const pendingItems = pendingGradingRows.rows.map((r) => ({
        challengeId: r.challenge_id,
        challengeTitle: r.challenge_title,
        pendingCount: Number(r.pending_count),
    }));
    const totalPendingGrading = pendingItems.reduce((s, x) => s + x.pendingCount, 0);

    const actionItems = [
        ...resultDeadlines.filter((d) => d.warning).map((d) => ({
            kind: "PUBLISH_RESULTS" as const,
            title: d.overdue ? `Quá hạn công bố kết quả: ${d.title}` : `Sắp đến hạn công bố kết quả: ${d.title}`,
            entityId: d.challengeId,
            challengeId: d.challengeId,
            dueAt: d.resultsDueAt,
            urgent: d.overdue,
        })),
        ...pendingItems.map((p) => ({
            kind: "GRADE_SUBMISSIONS" as const,
            title: `Còn ${p.pendingCount} bài chờ chấm: ${p.challengeTitle}`,
            entityId: p.challengeId,
            challengeId: p.challengeId,
            dueAt: null as Date | null,
            urgent: false,
        })),
        ...openAppeals.map((a) => ({
            kind: "REPLY_APPEAL" as const,
            title: `Phản hồi phúc tra: ${a.title}`,
            entityId: a.id,
            challengeId: a.challengeId,
            dueAt: null as Date | null,
            urgent: true,
        })),
        ...rescheduleInterviews.map((iv) => ({
            kind: "RESCHEDULE_INTERVIEW" as const,
            title: `Ứng viên xin đổi lịch phỏng vấn: ${iv.title}`,
            entityId: iv.id,
            challengeId: iv.challengeId,
            dueAt: iv.scheduledAt,
            urgent: false,
        })),
        ...changesRequested.map((c) => ({
            kind: "FIX_CHALLENGE" as const,
            title: `Nhà trường yêu cầu chỉnh sửa: ${c.title}`,
            entityId: c.id,
            challengeId: c.id,
            dueAt: null as Date | null,
            urgent: false,
        })),
    ];

    return {
        pendingGrading: { totalCount: totalPendingGrading, items: pendingItems },
        resultDeadlines,
        challengeComparison,
        actionItems,
    };
}

/** Bảng điều khiển tổng quan cho Doanh nghiệp (cache 60s, Redis lỗi vẫn chạy). */
export async function companyDashboard(actor: Actor, opts: { companyId?: string; clock?: Clock } = {}) {
    const companyId = resolveCompanyId(actor, opts.companyId);
    const now = opts.clock?.now ?? new Date();
    return cached(`dash:COMPANY:${companyId}`, DASH_TTL_SECONDS, async () => {
        const [{ funnel, dailyApplications }, details] = await Promise.all([
            loadCompanyFunnelAndDaily(companyId, now),
            loadCompanyComparisonAndDeadlines(companyId, now),
        ]);
        return {
            companyId,
            kpis: {
                totalApplications: { total: funnel.applied, current30d: funnel.current30d.applied, previous30d: funnel.previous30d.applied },
                selectedCandidates: { total: funnel.selected, current30d: funnel.current30d.selected, previous30d: funnel.previous30d.selected },
                pendingGradingCount: details.pendingGrading.totalCount,
                overdueResultsCount: details.resultDeadlines.filter((d) => d.overdue).length,
            },
            funnel,
            dailyApplications,
            ...details,
        };
    });
}

async function loadSchoolQueues(now: Date) {
    const [pendingChallenges, pendingCompanies, openAppeals, openReports] = await Promise.all([
        db
            .select({ id: schema.challenges.id, title: schema.challenges.title, companyName: schema.companies.name, createdAt: schema.challenges.updatedAt })
            .from(schema.challenges)
            .innerJoin(schema.companies, eq(schema.challenges.companyId, schema.companies.id))
            .where(eq(schema.challenges.status, "PENDING_REVIEW"))
            .orderBy(schema.challenges.updatedAt)
            .limit(20),
        db
            .select({ id: schema.companies.id, name: schema.companies.name, createdAt: schema.companies.createdAt })
            .from(schema.companies)
            .where(eq(schema.companies.status, "PENDING"))
            .orderBy(schema.companies.createdAt)
            .limit(20),
        db
            .select({ id: schema.appeals.id, challengeId: schema.appeals.challengeId, challengeTitle: schema.challenges.title, status: schema.appeals.status, createdAt: schema.appeals.createdAt })
            .from(schema.appeals)
            .innerJoin(schema.challenges, eq(schema.appeals.challengeId, schema.challenges.id))
            .where(inArray(schema.appeals.status, ["OPEN", "COMPANY_REPLIED"]))
            .orderBy(schema.appeals.createdAt)
            .limit(20),
        db
            .select({ id: schema.violationReports.id, challengeId: schema.violationReports.challengeId, challengeTitle: schema.challenges.title, createdAt: schema.violationReports.createdAt })
            .from(schema.violationReports)
            .innerJoin(schema.challenges, eq(schema.violationReports.challengeId, schema.challenges.id))
            .where(eq(schema.violationReports.status, "OPEN"))
            .orderBy(schema.violationReports.createdAt)
            .limit(20),
    ]);
    const waitHours = (d: Date) => Math.max(0, round2((now.getTime() - d.getTime()) / 3_600_000));
    return {
        challenges: pendingChallenges.map((c) => ({ ...c, waitHours: waitHours(c.createdAt) })),
        companies: pendingCompanies.map((c) => ({ ...c, waitHours: waitHours(c.createdAt) })),
        appeals: openAppeals.map((a) => ({ ...a, waitHours: waitHours(a.createdAt) })),
        reports: openReports.map((r) => ({ ...r, waitHours: waitHours(r.createdAt) })),
    };
}

async function loadSchoolAnalytics(now: Date) {
    const { start30, start60 } = periodBounds(now);
    const [kpiRes, facultyRes, overdueRows, trendRes, skillRes] = await Promise.all([
        db.execute<{
            total_students: number; cur_students: number; prev_students: number;
            total_selected: number; total_decided: number;
            cur_selected: number; cur_decided: number; prev_selected: number; prev_decided: number;
        }>(sql`
            SELECT
                count(DISTINCT a.student_id) FILTER (WHERE a.status <> 'WITHDRAWN')::int AS total_students,
                count(DISTINCT a.student_id) FILTER (WHERE a.status <> 'WITHDRAWN' AND a.applied_at >= ${start30} AND a.applied_at <= ${now})::int AS cur_students,
                count(DISTINCT a.student_id) FILTER (WHERE a.status <> 'WITHDRAWN' AND a.applied_at >= ${start60} AND a.applied_at < ${start30})::int AS prev_students,
                count(*) FILTER (WHERE a.status = 'SELECTED')::int AS total_selected,
                count(*) FILTER (WHERE a.status IN ('SELECTED', 'NOT_SELECTED'))::int AS total_decided,
                count(*) FILTER (WHERE a.status = 'SELECTED' AND a.applied_at >= ${start30} AND a.applied_at <= ${now})::int AS cur_selected,
                count(*) FILTER (WHERE a.status IN ('SELECTED', 'NOT_SELECTED') AND a.applied_at >= ${start30} AND a.applied_at <= ${now})::int AS cur_decided,
                count(*) FILTER (WHERE a.status = 'SELECTED' AND a.applied_at >= ${start60} AND a.applied_at < ${start30})::int AS prev_selected,
                count(*) FILTER (WHERE a.status IN ('SELECTED', 'NOT_SELECTED') AND a.applied_at >= ${start60} AND a.applied_at < ${start30})::int AS prev_decided
            FROM applications a
        `),
        db.execute<{ faculty_id: string; faculty_name: string; total_students: number; participating_students: number; selected_students: number }>(sql`
            SELECT
                f.id AS faculty_id, f.name AS faculty_name,
                count(DISTINCT sp.id)::int AS total_students,
                count(DISTINCT a.student_id) FILTER (WHERE a.status <> 'WITHDRAWN')::int AS participating_students,
                count(DISTINCT a.student_id) FILTER (WHERE a.status = 'SELECTED')::int AS selected_students
            FROM faculties f
            LEFT JOIN student_profiles sp ON sp.faculty_id = f.id
            LEFT JOIN applications a ON a.student_id = sp.id
            GROUP BY f.id, f.name
            ORDER BY participating_students DESC, f.name ASC
        `),
        db
            .select({
                challengeId: schema.challenges.id,
                title: schema.challenges.title,
                companyId: schema.companies.id,
                companyName: schema.companies.name,
                resultsDueAt: schema.challenges.resultsDueAt,
            })
            .from(schema.challenges)
            .innerJoin(schema.companies, eq(schema.challenges.companyId, schema.companies.id))
            .where(
                and(
                    eq(schema.challenges.status, "GRADING"),
                    isNull(schema.challenges.resultsPublishedAt),
                    lt(schema.challenges.resultsDueAt, now),
                ),
            )
            .orderBy(schema.challenges.resultsDueAt),
        db.execute<{ month: string; challenges_count: number; applications_count: number; selected_count: number }>(sql`
            WITH months AS (
                SELECT generate_series(
                    date_trunc('month', ${now}::timestamptz) - interval '5 months',
                    date_trunc('month', ${now}::timestamptz),
                    interval '1 month'
                ) AS m
            )
            SELECT
                to_char(months.m, 'YYYY-MM') AS month,
                (SELECT count(*)::int FROM challenges c WHERE date_trunc('month', c.created_at) = months.m) AS challenges_count,
                (SELECT count(*)::int FROM applications a WHERE date_trunc('month', a.applied_at) = months.m) AS applications_count,
                (SELECT count(*)::int FROM applications a WHERE a.status = 'SELECTED' AND date_trunc('month', a.applied_at) = months.m) AS selected_count
            FROM months
            ORDER BY months.m ASC
        `),
        db.execute<{ skill_id: string; name: string; category: string; challenge_count: number }>(sql`
            SELECT s.id AS skill_id, s.name, s.category, count(DISTINCT cs.challenge_id)::int AS challenge_count
            FROM challenge_skills cs
            JOIN challenges c ON c.id = cs.challenge_id
            JOIN skills s ON s.id = cs.skill_id
            WHERE c.status NOT IN ('DRAFT', 'REJECTED', 'CANCELLED')
            GROUP BY s.id, s.name, s.category
            ORDER BY challenge_count DESC, s.name ASC
            LIMIT 10
        `),
    ]);

    const k = kpiRes.rows[0];
    const calcRate = (sel: number, dec: number) => (dec > 0 ? round2((sel / dec) * 100) : 0);

    return {
        participatingStudents: {
            total: Number(k?.total_students ?? 0),
            current30d: Number(k?.cur_students ?? 0),
            previous30d: Number(k?.prev_students ?? 0),
        },
        selectionRate: {
            rate: calcRate(Number(k?.total_selected ?? 0), Number(k?.total_decided ?? 0)),
            selected: Number(k?.total_selected ?? 0),
            totalDecided: Number(k?.total_decided ?? 0),
            current30d: {
                rate: calcRate(Number(k?.cur_selected ?? 0), Number(k?.cur_decided ?? 0)),
                selected: Number(k?.cur_selected ?? 0),
                totalDecided: Number(k?.cur_decided ?? 0),
            },
            previous30d: {
                rate: calcRate(Number(k?.prev_selected ?? 0), Number(k?.prev_decided ?? 0)),
                selected: Number(k?.prev_selected ?? 0),
                totalDecided: Number(k?.prev_decided ?? 0),
            },
        },
        studentsByFaculty: facultyRes.rows.map((r) => ({
            facultyId: r.faculty_id,
            facultyName: r.faculty_name,
            totalStudents: Number(r.total_students),
            participatingStudents: Number(r.participating_students),
            selectedStudents: Number(r.selected_students),
        })),
        overdueResults: overdueRows.map((r) => ({
            ...r,
            overdueDays: r.resultsDueAt ? Math.max(0, round2((now.getTime() - r.resultsDueAt.getTime()) / DAY_MS)) : 0,
        })),
        monthlyTrends: trendRes.rows.map((r) => ({
            month: r.month,
            challengesCount: Number(r.challenges_count),
            applicationsCount: Number(r.applications_count),
            selectedCount: Number(r.selected_count),
        })),
        topDemandedSkills: skillRes.rows.map((r) => ({
            skillId: r.skill_id,
            name: r.name,
            category: r.category,
            challengeCount: Number(r.challenge_count),
        })),
    };
}

/** Bảng điều khiển tổng quan cho Nhà trường (cache 60s, Redis lỗi vẫn chạy). */
export async function schoolDashboard(actor: Actor, clock?: Clock) {
    if (actor.role !== "SCHOOL") {
        throw new AppError("FORBIDDEN", "Chỉ cán bộ nhà trường mới có quyền xem bảng điều khiển này");
    }
    const now = clock?.now ?? new Date();
    return cached(`dash:SCHOOL:${actor.id}`, DASH_TTL_SECONDS, async () => {
        const [approvalQueue, analytics] = await Promise.all([loadSchoolQueues(now), loadSchoolAnalytics(now)]);
        const pendingTotal =
            approvalQueue.challenges.length +
            approvalQueue.companies.length +
            approvalQueue.appeals.length +
            approvalQueue.reports.length;
        return {
            kpis: {
                pendingReviews: {
                    challenges: approvalQueue.challenges.length,
                    companies: approvalQueue.companies.length,
                    appeals: approvalQueue.appeals.length,
                    reports: approvalQueue.reports.length,
                    total: pendingTotal,
                },
                participatingStudents: analytics.participatingStudents,
                selectionRate: analytics.selectionRate,
                overdueCompaniesCount: new Set(analytics.overdueResults.map((r) => r.companyId)).size,
            },
            approvalQueue,
            studentsByFaculty: analytics.studentsByFaculty,
            overdueResults: analytics.overdueResults,
            monthlyTrends: analytics.monthlyTrends,
            topDemandedSkills: analytics.topDemandedSkills,
        };
    });
}
