import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { Actor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import { assertCompanyMember, assertStudentActor, assertUuidOrNotFound } from "./policy";
import { rankSubmissions, type CriterionDef, type RankInput } from "./scoring";

export interface RankingItem {
    applicationId: string;
    rank: number;
    total: number;
    perCriterion: Record<string, number>;
    submittedAt: Date;
}

export interface ScoreDistributionBin {
    range: string;
    min: number;
    max: number;
    count: number;
}

function buildScoreDistribution(totals: number[]): ScoreDistributionBin[] {
    const bins: ScoreDistributionBin[] = Array.from({ length: 10 }, (_, i) => ({
        range: `${i}-${i + 1}`,
        min: i,
        max: i + 1,
        count: 0,
    }));
    for (const total of totals) {
        // Điểm 10.00 nằm ở khoảng cuối 9-10
        const idx = Math.min(9, Math.max(0, Math.floor(total)));
        bins[idx]!.count += 1;
    }
    return bins;
}

function computeAverageScore(totals: number[]): number {
    if (totals.length === 0) return 0;
    let sumCents = 0;
    for (const total of totals) {
        sumCents += Math.round(total * 100);
    }
    return Math.floor((2 * sumCents + totals.length) / (2 * totals.length)) / 100;
}

function groupCommentsByCriterion(rows: { criterionId: string; comment: string }[]): Map<string, string[]> {
    const map = new Map<string, string[]>();
    for (const item of rows) {
        const text = item.comment.trim();
        if (!text) continue;
        const list = map.get(item.criterionId);
        if (list) list.push(text);
        else map.set(item.criterionId, [text]);
    }
    return map;
}

/** Xếp hạng các bài nộp đã chấm của một bài toán (không dùng điểm AI match_scores). */
export async function queryRanking(actor: Actor, challengeId: string): Promise<RankingItem[]> {
    assertUuidOrNotFound(challengeId, "Không tìm thấy bài toán");

    const [challenge] = await db
        .select({ id: schema.challenges.id, companyId: schema.challenges.companyId })
        .from(schema.challenges)
        .where(eq(schema.challenges.id, challengeId))
        .limit(1);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    assertCompanyMember(actor, challenge.companyId);

    const [criteriaRows, resultRows] = await Promise.all([
        db
            .select({ id: schema.challengeCriteria.id, weight: schema.challengeCriteria.weight, position: schema.challengeCriteria.position })
            .from(schema.challengeCriteria)
            .where(eq(schema.challengeCriteria.challengeId, challengeId))
            .orderBy(asc(schema.challengeCriteria.position)),
        db
            .select({
                applicationId: schema.results.applicationId,
                total: schema.results.total,
                breakdown: schema.results.breakdown,
                submittedAt: schema.applications.submittedAt,
                createdAt: schema.applications.createdAt,
            })
            .from(schema.results)
            .innerJoin(schema.applications, eq(schema.applications.id, schema.results.applicationId))
            .where(eq(schema.results.challengeId, challengeId)),
    ]);

    const criteriaDefs: CriterionDef[] = criteriaRows.map((c) => ({ id: c.id, weight: c.weight, position: c.position }));
    const rankInputs: RankInput[] = resultRows.map((r) => ({
        applicationId: r.applicationId,
        total: Number(r.total),
        perCriterion: Object.fromEntries(r.breakdown.map((b) => [b.criterionId, b.avg])),
        submittedAt: r.submittedAt ?? r.createdAt,
    }));

    return rankSubmissions(rankInputs, criteriaDefs);
}

/** Kết quả công bố cho sinh viên chủ đơn kèm phân bố điểm ẩn danh (không lộ thông tin người khác). */
export async function queryStudentResult(actor: Actor, applicationId: string): Promise<Record<string, unknown>> {
    const studentId = assertStudentActor(actor);
    assertUuidOrNotFound(applicationId, "Không tìm thấy đơn ứng tuyển");

    const [row] = await db
        .select({
            appId: schema.applications.id,
            appStudentId: schema.applications.studentId,
            appStatus: schema.applications.status,
            challengeId: schema.challenges.id,
            challengeTitle: schema.challenges.title,
            challengeStatus: schema.challenges.status,
            challengePublishedAt: schema.challenges.resultsPublishedAt,
        })
        .from(schema.applications)
        .innerJoin(schema.challenges, eq(schema.challenges.id, schema.applications.challengeId))
        .where(eq(schema.applications.id, applicationId))
        .limit(1);

    if (!row || row.appStudentId !== studentId) {
        throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
    }
    if (row.challengeStatus !== "CLOSED" || !row.challengePublishedAt) {
        throw new AppError("FORBIDDEN", "Kết quả bài toán chưa được công bố");
    }

    const [ownResultRows, ownScoreComments, allPublishedTotals] = await Promise.all([
        db
            .select({
                total: schema.results.total,
                rank: schema.results.rank,
                breakdown: schema.results.breakdown,
                feedback: schema.results.feedback,
                gradersCount: schema.results.gradersCount,
                publishedAt: schema.results.publishedAt,
            })
            .from(schema.results)
            .where(eq(schema.results.applicationId, applicationId))
            .limit(1),
        db
            .select({ criterionId: schema.scores.criterionId, comment: schema.scores.comment })
            .from(schema.scores)
            .where(eq(schema.scores.applicationId, applicationId)),
        db
            .select({ total: schema.results.total })
            .from(schema.results)
            .where(and(eq(schema.results.challengeId, row.challengeId), isNotNull(schema.results.publishedAt))),
    ]);

    const ownResult = ownResultRows[0];
    if (!ownResult || !ownResult.publishedAt) {
        throw new AppError("FORBIDDEN", "Kết quả bài toán chưa được công bố");
    }

    const commentsByCriterion = groupCommentsByCriterion(ownScoreComments);
    const breakdown = ownResult.breakdown.map((b) => ({ ...b, comments: commentsByCriterion.get(b.criterionId) ?? [] }));
    const totals = allPublishedTotals.map((r) => Number(r.total));

    return {
        applicationId: row.appId,
        challengeId: row.challengeId,
        challengeTitle: row.challengeTitle,
        status: row.appStatus,
        total: Number(ownResult.total),
        rank: ownResult.rank,
        totalSubmissions: totals.length,
        averageTotal: computeAverageScore(totals),
        feedback: ownResult.feedback,
        gradersCount: ownResult.gradersCount,
        publishedAt: ownResult.publishedAt,
        breakdown,
        distribution: buildScoreDistribution(totals),
    };
}
