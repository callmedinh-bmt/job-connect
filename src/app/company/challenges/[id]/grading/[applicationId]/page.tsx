import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { GradingWorkspaceView } from "@/components/grading/grading-workspace-view";
import {
    GRADABLE_STATUSES,
    buildDisagreementsByApp,
    loadCompanyChallengeBase,
    makeAnonymousCode,
    toIso,
} from "@/components/grading/server-data";
import type { GradingWorkspaceData, OtherGraderScoreSummary } from "@/components/grading/types";
import { ForbiddenState } from "@/components/shared/forbidden-state";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import { isUuid } from "@/modules/grading/policy";
import { listSubmissionVersions } from "@/modules/submission/service";

interface PageProps {
    params: Promise<{ id: string; applicationId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { id } = await params;
    const actor = await requirePageActor("COMPANY");
    try {
        const { challenge } = await loadCompanyChallengeBase(actor, id);
        return { title: `Phiếu chấm — ${challenge.title} | Doanh nghiệp` };
    } catch {
        return { title: "Phiếu chấm bài | Doanh nghiệp" };
    }
}

export default async function CompanyChallengeGradingWorkspacePage({ params }: PageProps) {
    const [actor, { id, applicationId }] = await Promise.all([requirePageActor("COMPANY"), params]);
    if (!isUuid(applicationId)) {
        notFound();
    }

    const { challenge, memberRole, criteria } = await loadCompanyChallengeBase(actor, id);

    if (challenge.status !== "GRADING" && challenge.status !== "CLOSED") {
        return (
            <ForbiddenState
                message="Chưa đến giai đoạn chấm bài. Bạn chỉ có thể xem bài nộp và chấm điểm khi bài toán đang ở trạng thái Đang chấm hoặc Đã kết thúc."
                homeHref={`/company/challenges/${challenge.id}`}
            />
        );
    }

    // Lấy toàn bộ đơn gradable để xác định đúng mã ẩn danh ổn định (#01, #02...)
    const allGradableApps = await db
        .select({
            id: schema.applications.id,
            status: schema.applications.status,
            studentName: schema.users.name,
            studentCode: schema.studentProfiles.studentCode,
        })
        .from(schema.applications)
        .innerJoin(schema.studentProfiles, eq(schema.applications.studentId, schema.studentProfiles.id))
        .innerJoin(schema.users, eq(schema.studentProfiles.userId, schema.users.id))
        .where(
            and(
                eq(schema.applications.challengeId, id),
                inArray(schema.applications.status, [...GRADABLE_STATUSES]),
            ),
        )
        .orderBy(asc(schema.applications.submittedAt), asc(schema.applications.createdAt));

    const appIndex = allGradableApps.findIndex((a) => a.id === applicationId);
    if (appIndex === -1) {
        notFound();
    }
    const appRow = allGradableApps[appIndex]!;

    let rawVersions: Awaited<ReturnType<typeof listSubmissionVersions>>;
    try {
        rawVersions = await listSubmissionVersions(actor, applicationId);
    } catch (err) {
        if (err instanceof AppError && err.code === "NOT_FOUND") notFound();
        if (err instanceof AppError && err.code === "FORBIDDEN") {
            return (
                <ForbiddenState
                    message={err.message}
                    homeHref={`/company/challenges/${challenge.id}`}
                />
            );
        }
        throw err;
    }

    const [assignments, allScores, resultRows] = await Promise.all([
        db
            .select({
                graderId: schema.gradingAssignments.graderId,
                graderName: schema.users.name,
                status: schema.gradingAssignments.status,
                finishedAt: schema.gradingAssignments.finishedAt,
            })
            .from(schema.gradingAssignments)
            .innerJoin(schema.users, eq(schema.gradingAssignments.graderId, schema.users.id))
            .where(eq(schema.gradingAssignments.applicationId, applicationId))
            .orderBy(asc(schema.gradingAssignments.createdAt)),
        db
            .select({
                applicationId: schema.scores.applicationId,
                criterionId: schema.scores.criterionId,
                graderId: schema.scores.graderId,
                score: schema.scores.score,
                comment: schema.scores.comment,
            })
            .from(schema.scores)
            .where(eq(schema.scores.applicationId, applicationId)),
        db
            .select({ total: schema.results.total })
            .from(schema.results)
            .where(eq(schema.results.applicationId, applicationId))
            .limit(1),
    ]);

    const myAssignmentRow = assignments.find((a) => a.graderId === actor.id) ?? null;
    const canEdit = challenge.status === "GRADING" && myAssignmentRow?.status === "PENDING";
    const anonymized = memberRole === "REVIEWER" && challenge.status === "GRADING";

    // Tránh ảnh hưởng chéo: chỉ hiện điểm của người chấm khác khi bản thân đã chấm xong hoặc không phải người đang chấm
    const canSeeOtherGraders = !canEdit;

    const scoresByGrader = new Map<string, { criterionId: string; score: number; comment: string }[]>();
    for (const s of allScores) {
        const list = scoresByGrader.get(s.graderId) ?? [];
        list.push({ criterionId: s.criterionId, score: Number(s.score), comment: s.comment });
        scoresByGrader.set(s.graderId, list);
    }

    const myScores = (scoresByGrader.get(actor.id) ?? []).map((s) => ({
        criterionId: s.criterionId,
        score: s.score,
        comment: s.comment,
    }));

    const otherGraders: OtherGraderScoreSummary[] = canSeeOtherGraders
        ? assignments
              .filter((a) => a.graderId !== actor.id || !myAssignmentRow)
              .map((a) => ({
                  graderId: a.graderId,
                  graderName: a.graderName,
                  status: a.status,
                  scores: scoresByGrader.get(a.graderId) ?? [],
              }))
        : [];

    const criteriaNameById = new Map(criteria.map((c) => [c.id, c.name]));
    const disagreements = canSeeOtherGraders
        ? (buildDisagreementsByApp(allScores, criteriaNameById).get(applicationId) ?? [])
        : [];

    const workspaceData: GradingWorkspaceData = {
        challenge,
        applicationId,
        anonymousCode: makeAnonymousCode(appIndex),
        studentName: anonymized ? null : appRow.studentName,
        studentCode: anonymized ? null : appRow.studentCode,
        anonymized,
        applicationStatus: appRow.status,
        criteria,
        versions: rawVersions.map((v) => ({
            version: v.version,
            submittedAt: v.submittedAt.toISOString(),
            isFinal: v.isFinal,
            repoUrl: v.repoUrl,
            demoUrl: v.demoUrl,
            videoUrl: v.videoUrl,
            notes: v.notes,
            files: v.files,
        })),
        myAssignment: myAssignmentRow
            ? { status: myAssignmentRow.status, finishedAt: toIso(myAssignmentRow.finishedAt) }
            : null,
        myScores,
        otherGraders,
        aggregatedTotal: resultRows[0] ? Number(resultRows[0].total) : null,
        disagreements,
        canEdit,
    };

    return <GradingWorkspaceView data={workspaceData} />;
}
