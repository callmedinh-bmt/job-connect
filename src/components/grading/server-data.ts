import { and, asc, eq, isNotNull, ne, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/lib/db";
import type { Actor } from "@/lib/session";
import { getChallengeDetail } from "@/modules/challenge/queries";
import type { ChallengeStatus, MemberRole } from "@/modules/common/enums";
import { AppError } from "@/modules/common/errors";
import { detectDisagreement } from "@/modules/grading/scoring";
import type { ChallengeNavContext, DisagreementInfo, GradingCriterionItem } from "./types";

export const GRADABLE_STATUSES = ["SUBMITTED", "GRADED", "INTERVIEW", "SELECTED", "NOT_SELECTED"] as const;

export function toIso(value: unknown): string | null {
    if (!value) return null;
    return new Date(value as string | Date).toISOString();
}

export interface LoadedChallengeBase {
    challenge: ChallengeNavContext;
    companyId: string;
    memberRole: MemberRole;
    criteria: GradingCriterionItem[];
}

/** Tải thông tin bài toán, xác thực quyền thành viên công ty và trả về ngữ cảnh điều hướng + tiêu chí chấm. */
export async function loadCompanyChallengeBase(actor: Actor, challengeId: string): Promise<LoadedChallengeBase> {
    let detail: Record<string, unknown>;
    try {
        detail = await getChallengeDetail(actor, challengeId);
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

    const [appStatsRows, interviewCountRows, criteriaRows] = await Promise.all([
        db
            .select({
                applicationsCount: sql<number>`count(*) FILTER (WHERE ${ne(schema.applications.status, "WITHDRAWN")})::int`,
                pendingGradingCount: sql<number>`count(*) FILTER (WHERE ${schema.applications.status} = 'SUBMITTED')::int`,
            })
            .from(schema.applications)
            .where(eq(schema.applications.challengeId, challengeId)),
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(schema.interviews)
            .innerJoin(schema.applications, eq(schema.interviews.applicationId, schema.applications.id))
            .where(eq(schema.applications.challengeId, challengeId)),
        db
            .select({
                id: schema.challengeCriteria.id,
                name: schema.challengeCriteria.name,
                description: schema.challengeCriteria.description,
                category: schema.challengeCriteria.category,
                weight: schema.challengeCriteria.weight,
                position: schema.challengeCriteria.position,
            })
            .from(schema.challengeCriteria)
            .where(eq(schema.challengeCriteria.challengeId, challengeId))
            .orderBy(asc(schema.challengeCriteria.position)),
    ]);

    const statsRow = appStatsRows[0];
    const challenge: ChallengeNavContext = {
        id: challengeId,
        title: String(detail.title ?? ""),
        status: detail.status as ChallengeStatus,
        positions: Number(detail.positions ?? 0),
        submitDeadline: toIso(detail.submitDeadline),
        resultsDueAt: toIso(detail.resultsDueAt),
        resultsPublishedAt: toIso(detail.resultsPublishedAt),
        stats: {
            applicationsCount: statsRow?.applicationsCount ?? 0,
            pendingGradingCount: statsRow?.pendingGradingCount ?? 0,
            interviewsCount: interviewCountRows[0]?.count ?? 0,
        },
    };

    return {
        challenge,
        companyId,
        memberRole: membership.role,
        criteria: criteriaRows,
    };
}

/** Nhóm danh sách cảnh báo lệch điểm >= 3 theo từng đơn ứng tuyển. */
export function buildDisagreementsByApp(
    scoreRows: { applicationId: string; criterionId: string; graderId: string; score: string }[],
    criteriaNameById: Map<string, string>,
): Map<string, DisagreementInfo[]> {
    const byApp = new Map<string, { criterionId: string; graderId: string; score: number }[]>();
    for (const row of scoreRows) {
        const list = byApp.get(row.applicationId);
        const entry = { criterionId: row.criterionId, graderId: row.graderId, score: Number(row.score) };
        if (list) list.push(entry);
        else byApp.set(row.applicationId, [entry]);
    }

    const result = new Map<string, DisagreementInfo[]>();
    for (const [appId, entries] of byApp) {
        const raw = detectDisagreement(entries, 3);
        if (raw.length === 0) continue;
        const maxByCrit = new Map<string, number>();
        for (const d of raw) {
            const prev = maxByCrit.get(d.criterionId) ?? 0;
            if (d.diff > prev) maxByCrit.set(d.criterionId, d.diff);
        }
        result.set(
            appId,
            [...maxByCrit.entries()].map(([criterionId, diff]) => ({
                criterionId,
                criterionName: criteriaNameById.get(criterionId) ?? "Tiêu chí",
                diff,
            })),
        );
    }
    return result;
}

/** Tạo mã ẩn danh ổn định theo thứ tự nộp bài (Bài nộp #01, #02...). */
export function makeAnonymousCode(index: number): string {
    return `Bài nộp #${String(index + 1).padStart(2, "0")}`;
}

export { and, isNotNull };
