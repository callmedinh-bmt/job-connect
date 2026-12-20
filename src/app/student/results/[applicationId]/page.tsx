import { notFound } from "next/navigation";
import { and, eq, isNotNull } from "drizzle-orm";
import { addDays } from "@/lib/datetime";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import { getSetting } from "@/modules/common/settings";
import { queryStudentResult } from "@/modules/grading/queries";
import type { ApplicationStatus } from "@/modules/common/enums";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/base/buttons/button";
import {
    ResultDetailView,
    type ResultBreakdownItem,
    type ScoreDistributionBin,
    type StudentAppealInfo,
    type StudentResultPayload,
} from "@/components/student-flow/result-detail-view";

interface PageProps {
    params: Promise<{ applicationId: string }>;
}

interface RawResult {
    applicationId: string;
    challengeId: string;
    challengeTitle: string;
    status: ApplicationStatus;
    total: number;
    rank: number | null;
    totalSubmissions: number;
    averageTotal: number;
    feedback: string;
    gradersCount: number;
    publishedAt: Date;
    breakdown: ResultBreakdownItem[];
    distribution: ScoreDistributionBin[];
}

function computeCriterionAverages(
    rows: { breakdown: { criterionId: string; avg: number }[] }[],
): Record<string, number> {
    const sums = new Map<string, { sum: number; count: number }>();
    for (const row of rows) {
        for (const item of row.breakdown) {
            const cur = sums.get(item.criterionId) ?? { sum: 0, count: 0 };
            cur.sum += item.avg;
            cur.count += 1;
            sums.set(item.criterionId, cur);
        }
    }
    const out: Record<string, number> = {};
    for (const [id, { sum, count }] of sums.entries()) {
        if (count > 0) out[id] = Math.round((sum / count) * 100) / 100;
    }
    return out;
}

export default async function StudentResultDetailPage({ params }: PageProps) {
    const [actor, { applicationId }] = await Promise.all([requirePageActor("STUDENT"), params]);

    let raw: RawResult;
    try {
        raw = (await queryStudentResult(actor, applicationId)) as unknown as RawResult;
    } catch (err) {
        if (err instanceof AppError && err.code === "NOT_FOUND") {
            notFound();
        }
        if (err instanceof AppError && err.code === "FORBIDDEN") {
            return (
                <div className="rounded-xl bg-primary ring-1 ring-secondary">
                    <EmptyState
                        title="Kết quả chưa được công bố"
                        description="Doanh nghiệp chưa công bố kết quả chấm điểm cho bài toán này. Bạn sẽ nhận được thông báo ngay khi có kết quả."
                        action={
                            <Button href="/student/results" color="secondary" size="sm">
                                Quay lại danh sách kết quả
                            </Button>
                        }
                    />
                </div>
            );
        }
        throw err;
    }

    const [companyRows, allPublishedBreakdowns, appealRows, appealWindowDays] = await Promise.all([
        db
            .select({ companyName: schema.companies.name })
            .from(schema.challenges)
            .innerJoin(schema.companies, eq(schema.challenges.companyId, schema.companies.id))
            .where(eq(schema.challenges.id, raw.challengeId))
            .limit(1),
        db
            .select({ breakdown: schema.results.breakdown })
            .from(schema.results)
            .where(and(eq(schema.results.challengeId, raw.challengeId), isNotNull(schema.results.publishedAt))),
        db
            .select({
                id: schema.appeals.id,
                reason: schema.appeals.reason,
                status: schema.appeals.status,
                companyReply: schema.appeals.companyReply,
                resolution: schema.appeals.resolution,
                resolvedAt: schema.appeals.resolvedAt,
                createdAt: schema.appeals.createdAt,
            })
            .from(schema.appeals)
            .where(eq(schema.appeals.applicationId, applicationId))
            .limit(1),
        getSetting("appeal.windowDays"),
    ]);

    const publishedAt = new Date(raw.publishedAt);
    const appealDeadlineIso = addDays(publishedAt, appealWindowDays).toISOString();

    const serializedResult: StudentResultPayload = {
        applicationId: raw.applicationId,
        challengeId: raw.challengeId,
        challengeTitle: raw.challengeTitle,
        status: raw.status,
        total: raw.total,
        rank: raw.rank,
        totalSubmissions: raw.totalSubmissions,
        averageTotal: raw.averageTotal,
        feedback: raw.feedback,
        gradersCount: raw.gradersCount,
        publishedAt: publishedAt.toISOString(),
        breakdown: raw.breakdown,
        distribution: raw.distribution,
    };

    const appealRow = appealRows[0];
    const appeal: StudentAppealInfo | null = appealRow
        ? {
              id: appealRow.id,
              reason: appealRow.reason,
              status: appealRow.status,
              companyReply: appealRow.companyReply,
              resolution: appealRow.resolution,
              resolvedAt: appealRow.resolvedAt ? appealRow.resolvedAt.toISOString() : null,
              createdAt: appealRow.createdAt.toISOString(),
          }
        : null;

    return (
        <ResultDetailView
            initialResult={serializedResult}
            companyName={companyRows[0]?.companyName ?? ""}
            criterionAverages={computeCriterionAverages(allPublishedBreakdowns)}
            appeal={appeal}
            appealDeadlineIso={appealDeadlineIso}
            appealWindowDays={appealWindowDays}
            serverNowIso={new Date().toISOString()}
        />
    );
}
