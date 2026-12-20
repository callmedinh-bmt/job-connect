import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, desc, eq, isNotNull, ne, sql } from "drizzle-orm";
import { ChallengeOperateView } from "@/components/company-challenge/challenge-operate-view";
import type {
    ChallengeAuditEvent,
    ChallengeOperateData,
    ChallengeQuestionManageItem,
    ChallengeReviewItem,
} from "@/components/company-challenge/types";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { getChallengeDetail } from "@/modules/challenge/queries";
import type { ChallengeStatus, IpOwnership, ReviewDecision, SkillKind, WorkMode } from "@/modules/common/enums";
import { AppError } from "@/modules/common/errors";

interface PageProps {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ tab?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { id } = await params;
    const actor = await requirePageActor("COMPANY");
    try {
        const detail = await getChallengeDetail(actor, id);
        return { title: `${String(detail.title ?? "Bài toán")} | Doanh nghiệp` };
    } catch {
        return { title: "Quản lý bài toán | Doanh nghiệp" };
    }
}

export default async function CompanyChallengeOperatePage({ params, searchParams }: PageProps) {
    const [actor, { id }, sp] = await Promise.all([requirePageActor("COMPANY"), params, searchParams]);

    let detail: Record<string, unknown>;
    try {
        detail = await getChallengeDetail(actor, id);
    } catch (err) {
        if (err instanceof AppError && err.code === "NOT_FOUND") {
            notFound();
        }
        throw err;
    }

    const companyId = String(detail.companyId ?? "");
    const membership = actor.memberships.find((m) => m.companyId === companyId);
    if (!membership) {
        notFound();
    }

    const canWrite = membership.role === "OWNER" || membership.role === "RECRUITER";

    const [reviewRows, auditRows, appStatsRows, interviewCountRows] = await Promise.all([
        db
            .select({
                id: schema.challengeReviews.id,
                decision: schema.challengeReviews.decision,
                reason: schema.challengeReviews.reason,
                checklist: schema.challengeReviews.checklist,
                sectionComments: schema.challengeReviews.sectionComments,
                version: schema.challengeReviews.version,
                createdAt: schema.challengeReviews.createdAt,
                reviewerName: schema.users.name,
            })
            .from(schema.challengeReviews)
            .innerJoin(schema.users, eq(schema.challengeReviews.reviewerId, schema.users.id))
            .where(eq(schema.challengeReviews.challengeId, id))
            .orderBy(desc(schema.challengeReviews.createdAt)),
        db
            .select({
                id: schema.auditLogs.id,
                action: schema.auditLogs.action,
                before: schema.auditLogs.before,
                after: schema.auditLogs.after,
                createdAt: schema.auditLogs.createdAt,
                actorName: schema.users.name,
            })
            .from(schema.auditLogs)
            .leftJoin(schema.users, eq(schema.auditLogs.actorId, schema.users.id))
            .where(and(eq(schema.auditLogs.entityType, "challenge"), eq(schema.auditLogs.entityId, id)))
            .orderBy(desc(schema.auditLogs.createdAt))
            .limit(30),
        db
            .select({
                applicationsCount: sql<number>`count(*) FILTER (WHERE ${ne(schema.applications.status, "WITHDRAWN")})::int`,
                shortlistedCount: sql<number>`count(*) FILTER (WHERE ${isNotNull(schema.applications.shortlistedAt)} AND ${ne(schema.applications.status, "WITHDRAWN")})::int`,
                submittedCount: sql<number>`count(*) FILTER (WHERE ${isNotNull(schema.applications.submittedAt)})::int`,
                pendingGradingCount: sql<number>`count(*) FILTER (WHERE ${schema.applications.status} = 'SUBMITTED')::int`,
                gradedCount: sql<number>`count(*) FILTER (WHERE ${schema.applications.status} IN ('GRADED', 'INTERVIEW', 'SELECTED', 'NOT_SELECTED'))::int`,
            })
            .from(schema.applications)
            .where(eq(schema.applications.challengeId, id)),
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(schema.interviews)
            .innerJoin(schema.applications, eq(schema.interviews.applicationId, schema.applications.id))
            .where(eq(schema.applications.challengeId, id)),
    ]);

    const company = detail.company as { name: string } | undefined;
    const toIso = (val: unknown): string | null =>
        val ? new Date(val as string | Date).toISOString() : null;

    const reviews: ChallengeReviewItem[] = reviewRows.map((r) => ({
        id: r.id,
        decision: r.decision as ReviewDecision,
        reason: r.reason,
        checklist: r.checklist ?? {},
        sectionComments: r.sectionComments ?? {},
        version: r.version,
        reviewerName: r.reviewerName,
        createdAt: r.createdAt.toISOString(),
    }));

    const auditEvents: ChallengeAuditEvent[] = auditRows
        .filter((ev) => ev.action !== "challenge.update")
        .map((ev) => ({
            id: ev.id,
            action: ev.action,
            actorName: ev.actorName ?? null,
            beforeStatus: typeof ev.before?.status === "string" ? ev.before.status : null,
            afterStatus: typeof ev.after?.status === "string" ? ev.after.status : null,
            reason:
                typeof ev.after?.reason === "string"
                    ? ev.after.reason
                    : typeof ev.after?.cancelReason === "string"
                      ? ev.after.cancelReason
                      : null,
            createdAt: ev.createdAt.toISOString(),
        }));

    const questions: ChallengeQuestionManageItem[] = (
        (detail.questions as Record<string, unknown>[]) ?? []
    ).map((q) => ({
        id: String(q.id),
        question: String(q.question ?? ""),
        answer: q.answer ? String(q.answer) : null,
        answeredAt: toIso(q.answeredAt),
        createdAt: toIso(q.createdAt) ?? new Date().toISOString(),
        askerName: String(q.askerName ?? "Sinh viên"),
    }));

    const statsRow = appStatsRows[0];
    const data: ChallengeOperateData = {
        id,
        status: detail.status as ChallengeStatus,
        title: String(detail.title ?? ""),
        summary: String(detail.summary ?? ""),
        field: String(detail.field ?? ""),
        position: String(detail.position ?? ""),
        workMode: detail.workMode as WorkMode,
        location: String(detail.location ?? ""),
        context: String(detail.context ?? ""),
        problem: String(detail.problem ?? ""),
        requirements: String(detail.requirements ?? ""),
        deliverables: String(detail.deliverables ?? ""),
        benefitType: String(detail.benefitType ?? ""),
        benefitMin: detail.benefitMin != null ? Number(detail.benefitMin) : null,
        benefitMax: detail.benefitMax != null ? Number(detail.benefitMax) : null,
        benefitsText: String(detail.benefitsText ?? ""),
        ipOwnership: detail.ipOwnership as IpOwnership,
        ipTermsText: String(detail.ipTermsText ?? ""),
        estimatedHours: Number(detail.estimatedHours ?? 0),
        candidateSlots: Number(detail.candidateSlots ?? 0),
        positions: Number(detail.positions ?? 0),
        opensAt: toIso(detail.opensAt),
        applyDeadline: toIso(detail.applyDeadline),
        workStartsAt: toIso(detail.workStartsAt),
        submitDeadline: toIso(detail.submitDeadline),
        resultsDueAt: toIso(detail.resultsDueAt),
        resultsPublishedAt: toIso(detail.resultsPublishedAt),
        cancelReason: detail.cancelReason ? String(detail.cancelReason) : null,
        criteriaLockedAt: toIso(detail.criteriaLockedAt),
        createdAt: toIso(detail.createdAt) ?? new Date().toISOString(),
        updatedAt: toIso(detail.updatedAt) ?? new Date().toISOString(),
        companyName: company?.name ?? "Doanh nghiệp",
        skills: ((detail.skills as Record<string, unknown>[]) ?? []).map((s) => ({
            id: String(s.id),
            skillId: String(s.skillId),
            name: String(s.name),
            category: String(s.category ?? "Khác"),
            kind: s.kind as SkillKind,
            level: Number(s.level ?? 3),
        })),
        criteria: ((detail.criteria as Record<string, unknown>[]) ?? []).map((c) => ({
            id: String(c.id),
            position: Number(c.position ?? 0),
            name: String(c.name ?? ""),
            description: String(c.description ?? ""),
            category: String(c.category ?? "Chung"),
            weight: Number(c.weight ?? 0),
        })),
        questions,
        reviews,
        auditEvents,
        stats: {
            applicationsCount: statsRow?.applicationsCount ?? Number(detail.applicationsCount ?? 0),
            shortlistedCount: statsRow?.shortlistedCount ?? 0,
            submittedCount: statsRow?.submittedCount ?? 0,
            pendingGradingCount: statsRow?.pendingGradingCount ?? 0,
            gradedCount: statsRow?.gradedCount ?? 0,
            interviewsCount: interviewCountRows[0]?.count ?? 0,
        },
    };

    const initialTab = sp.tab === "qa" ? "qa" : "overview";

    return <ChallengeOperateView data={data} canWrite={canWrite} initialTab={initialTab} />;
}
