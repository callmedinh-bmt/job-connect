import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { ApplicantDetailView } from "@/components/applicants/applicant-detail-view";
import {
    parseProfileSnapshot,
    type ApplicantDetailPageData,
    type ApplicantStatusHistoryItem,
    type ApplicantSubmissionVersion,
    type ChallengeApplicantContext,
    type SerializedMatchExplain,
} from "@/components/applicants/types";
import { ForbiddenState } from "@/components/shared/forbidden-state";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { countHoldingSlots, getApplicationDetail } from "@/modules/application/queries";
import { getChallengeDetail } from "@/modules/challenge/queries";
import type { ApplicationStatus, ChallengeStatus, SkillKind } from "@/modules/common/enums";
import { AppError } from "@/modules/common/errors";
import { getExplanation, isAiMatchEnabled } from "@/modules/matching/queries";
import { listSubmissionVersions } from "@/modules/submission/service";

interface PageProps {
    params: Promise<{ id: string; applicationId: string }>;
}

function toIso(val: unknown): string | null {
    if (!val) return null;
    const d = val instanceof Date ? val : new Date(String(val));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { applicationId } = await params;
    const actor = await requirePageActor("COMPANY");
    try {
        const app = await getApplicationDetail(actor, applicationId);
        const st = app.student as { fullName?: string } | undefined;
        return { title: `${st?.fullName ?? "Ứng viên"} | Quản lý ứng viên` };
    } catch {
        return { title: "Chi tiết ứng viên | Doanh nghiệp" };
    }
}

export default async function CompanyApplicantDetailPage({ params }: PageProps) {
    const [actor, { id: challengeId, applicationId }] = await Promise.all([
        requirePageActor("COMPANY"),
        params,
    ]);

    let challengeDetail: Record<string, unknown>;
    try {
        challengeDetail = await getChallengeDetail(actor, challengeId);
    } catch (err) {
        if (err instanceof AppError && err.code === "NOT_FOUND") notFound();
        if (err instanceof AppError && err.code === "FORBIDDEN") {
            return <ForbiddenState requiredRole="Doanh nghiệp" homeHref="/company/challenges" />;
        }
        throw err;
    }

    const companyId = String(challengeDetail.companyId ?? "");
    const membership = actor.memberships.find((m) => m.companyId === companyId);
    if (!membership) {
        return <ForbiddenState requiredRole="Doanh nghiệp" homeHref="/company/challenges" />;
    }

    // Kiểm tra đơn thuộc bài toán này và xử lý riêng trường hợp hết hạn lưu trữ (purgedAt).
    const [appCheck] = await db
        .select({
            id: schema.applications.id,
            challengeId: schema.applications.challengeId,
            studentId: schema.applications.studentId,
            purgedAt: schema.applications.purgedAt,
            aiScoreVisible: schema.studentProfiles.aiScoreVisible,
        })
        .from(schema.applications)
        .innerJoin(schema.studentProfiles, eq(schema.applications.studentId, schema.studentProfiles.id))
        .where(and(eq(schema.applications.id, applicationId), eq(schema.applications.challengeId, challengeId)))
        .limit(1);

    if (!appCheck) {
        notFound();
    }

    if (appCheck.purgedAt !== null) {
        return (
            <ForbiddenState
                message="Hồ sơ ứng viên này đã hết hạn lưu trữ và đã được xóa khỏi hệ thống theo chính sách bảo mật dữ liệu."
                homeHref={`/company/challenges/${challengeId}/applicants`}
            />
        );
    }

    let appDetail: Record<string, unknown>;
    try {
        appDetail = await getApplicationDetail(actor, applicationId);
    } catch (err) {
        if (err instanceof AppError && err.code === "FORBIDDEN") {
            return <ForbiddenState requiredRole="Doanh nghiệp" homeHref={`/company/challenges/${challengeId}/applicants`} />;
        }
        if (err instanceof AppError && err.code === "NOT_FOUND") notFound();
        throw err;
    }

    const studentId = String(appDetail.studentId);
    const aiEnabled = await isAiMatchEnabled();

    const [holdingSlots, explainRaw, historyRows, resultRows] = await Promise.all([
        countHoldingSlots(challengeId),
        getExplanation(actor, challengeId, studentId).catch(() => ({
            status: "PENDING" as const,
            fitScore: null,
            potentialScore: null,
            label: null,
            components: null,
            explanation: null,
        })),
        db
            .select({
                id: schema.applicationStatusHistory.id,
                fromStatus: schema.applicationStatusHistory.fromStatus,
                toStatus: schema.applicationStatusHistory.toStatus,
                reason: schema.applicationStatusHistory.reason,
                createdAt: schema.applicationStatusHistory.createdAt,
                actorName: schema.users.name,
            })
            .from(schema.applicationStatusHistory)
            .leftJoin(schema.users, eq(schema.applicationStatusHistory.actorId, schema.users.id))
            .where(eq(schema.applicationStatusHistory.applicationId, applicationId))
            .orderBy(asc(schema.applicationStatusHistory.createdAt)),
        db
            .select({ total: schema.results.total, rank: schema.results.rank })
            .from(schema.results)
            .where(eq(schema.results.applicationId, applicationId))
            .limit(1),
    ]);

    let submissions: ApplicantSubmissionVersion[] = [];
    let submissionsRestrictedMessage: string | null = null;
    try {
        const rawSubs = await listSubmissionVersions(actor, applicationId);
        submissions = rawSubs.map((s) => ({
            version: s.version,
            submittedAt: s.submittedAt.toISOString(),
            isFinal: s.isFinal,
            repoUrl: s.repoUrl,
            demoUrl: s.demoUrl,
            videoUrl: s.videoUrl,
            notes: s.notes,
            files: s.files,
        }));
    } catch (err) {
        if (err instanceof AppError && err.code === "FORBIDDEN") {
            submissionsRestrictedMessage = err.message;
        } else {
            throw err;
        }
    }

    const candidateSlots = Number(challengeDetail.candidateSlots ?? 0);
    const challengeContext: ChallengeApplicantContext = {
        id: challengeId,
        title: String(challengeDetail.title ?? "Bài toán"),
        status: challengeDetail.status as ChallengeStatus,
        candidateSlots,
        holdingSlots,
        slotsLeft: Math.max(0, candidateSlots - holdingSlots),
        gpaFilterEnabled: Boolean(challengeDetail.gpaFilterEnabled),
        minGpa: challengeDetail.minGpa != null ? Number(challengeDetail.minGpa) : null,
        skills: ((challengeDetail.skills as Record<string, unknown>[]) ?? []).map((s) => ({
            skillId: String(s.skillId),
            name: String(s.name),
            kind: (s.kind === "PREFERRED" ? "PREFERRED" : "REQUIRED") as SkillKind,
            level: Number(s.level ?? 3),
        })),
    };

    const st = (appDetail.student as Record<string, unknown>) ?? {};
    const statusHistory: ApplicantStatusHistoryItem[] = historyRows.map((h) => ({
        id: h.id,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        reason: h.reason,
        actorName: h.actorName ?? null,
        createdAt: h.createdAt.toISOString(),
    }));

    const explain: SerializedMatchExplain = {
        status: explainRaw.status,
        kind: "kind" in explainRaw ? explainRaw.kind : undefined,
        fitScore: explainRaw.fitScore,
        potentialScore: explainRaw.potentialScore,
        label: explainRaw.label,
        components: explainRaw.components,
        explanation: explainRaw.explanation,
        summaryLines: "summaryLines" in explainRaw ? explainRaw.summaryLines : undefined,
        algorithmVersion: "algorithmVersion" in explainRaw ? explainRaw.algorithmVersion : undefined,
        modelVersion: "modelVersion" in explainRaw ? explainRaw.modelVersion : undefined,
        computedAt: "computedAt" in explainRaw ? toIso(explainRaw.computedAt) : null,
    };

    const resultRow = resultRows[0];

    const pageData: ApplicantDetailPageData = {
        id: applicationId,
        challengeId,
        studentId,
        status: appDetail.status as ApplicationStatus,
        motivation: String(appDetail.motivation ?? ""),
        cvId: appDetail.cvId ? String(appDetail.cvId) : null,
        cvCopyName: appDetail.cvCopyName ? String(appDetail.cvCopyName) : null,
        retainConsent: Boolean(appDetail.retainConsent),
        appliedAt: toIso(appDetail.appliedAt) ?? new Date().toISOString(),
        shortlistedAt: toIso(appDetail.shortlistedAt),
        submittedAt: toIso(appDetail.submittedAt),
        decidedAt: toIso(appDetail.decidedAt),
        statusReason: appDetail.statusReason ? String(appDetail.statusReason) : null,
        student: {
            id: studentId,
            fullName: String(st.fullName ?? "Sinh viên"),
            email: st.email ? String(st.email) : null,
            phone: st.phone ? String(st.phone) : null,
            aiScoreVisible: appCheck.aiScoreVisible,
        },
        snapshot: parseProfileSnapshot(appDetail.profileSnapshot),
        workScore: resultRow?.total != null ? Number(resultRow.total) : null,
        rank: resultRow?.rank ?? null,
        statusHistory,
        submissions,
        submissionsRestrictedMessage,
        explain,
        challenge: challengeContext,
        canWrite: membership.role === "OWNER" || membership.role === "RECRUITER",
        aiEnabled,
    };

    return <ApplicantDetailView data={pageData} />;
}
