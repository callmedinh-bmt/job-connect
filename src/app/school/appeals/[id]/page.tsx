import { notFound } from "next/navigation";
import { requirePageActor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import { getAppealDetail } from "@/modules/school/queries";
import { AppealDetailView, type AppealDetail } from "@/components/school/appeals/appeal-detail-view";

interface PageProps {
    params: Promise<{ id: string }>;
}

export default async function SchoolAppealDetailPage({ params }: PageProps) {
    const [actor, { id }] = await Promise.all([requirePageActor("SCHOOL"), params]);

    let raw: Awaited<ReturnType<typeof getAppealDetail>>;
    try {
        raw = await getAppealDetail(actor, id);
    } catch (err) {
        if (err instanceof AppError && err.code === "NOT_FOUND") notFound();
        throw err;
    }

    const detail: AppealDetail = {
        id: raw.id,
        challengeId: raw.challengeId,
        challengeTitle: raw.challengeTitle,
        companyName: raw.companyName,
        studentName: raw.studentName,
        studentCode: raw.studentCode,
        studentEmail: raw.studentEmail,
        status: raw.status,
        reason: raw.reason,
        companyReply: raw.companyReply,
        resolution: raw.resolution,
        resolvedAt: raw.resolvedAt ? raw.resolvedAt.toISOString() : null,
        createdAt: raw.createdAt.toISOString(),
        updatedAt: raw.updatedAt.toISOString(),
        result: raw.result
            ? {
                  total: Number(raw.result.total),
                  rank: raw.result.rank,
                  feedback: raw.result.feedback,
                  gradersCount: raw.result.gradersCount,
                  breakdown: raw.result.breakdown.map((b) => ({ name: b.name, weight: b.weight, avg: b.avg })),
              }
            : null,
        scores: raw.scores.map((s) => ({
            criterionId: s.criterionId,
            criterionName: s.criterionName,
            graderName: s.graderName,
            score: Number(s.score),
            comment: s.comment,
        })),
    };

    return <AppealDetailView appeal={detail} />;
}
