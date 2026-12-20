import type { Metadata } from "next";
import { and, desc, eq, inArray } from "drizzle-orm";
import { RankingView } from "@/components/grading/ranking-view";
import {
    GRADABLE_STATUSES,
    buildDisagreementsByApp,
    loadCompanyChallengeBase,
    toIso,
} from "@/components/grading/server-data";
import type { AppealRowItem, RankingPageData, RankingRowItem } from "@/components/grading/types";
import { addDays } from "@/lib/datetime";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { getSetting } from "@/modules/common/settings";
import { getRanking } from "@/modules/grading/service";

interface PageProps {
    params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { id } = await params;
    const actor = await requirePageActor("COMPANY");
    try {
        const { challenge } = await loadCompanyChallengeBase(actor, id);
        return { title: `Bảng xếp hạng — ${challenge.title} | Doanh nghiệp` };
    } catch {
        return { title: "Bảng xếp hạng | Doanh nghiệp" };
    }
}

export default async function CompanyChallengeRankingPage({ params }: PageProps) {
    const [actor, { id }] = await Promise.all([requirePageActor("COMPANY"), params]);
    const { challenge, memberRole, criteria } = await loadCompanyChallengeBase(actor, id);
    const canWrite = memberRole === "OWNER" || memberRole === "RECRUITER";

    const [ranked, deadlineDays, gradableApps, resultRows, appealRows] = await Promise.all([
        getRanking(actor, id),
        getSetting("results.deadlineDays"),
        db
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
            ),
        db
            .select({
                applicationId: schema.results.applicationId,
                total: schema.results.total,
                rank: schema.results.rank,
                gradersCount: schema.results.gradersCount,
                feedback: schema.results.feedback,
            })
            .from(schema.results)
            .where(eq(schema.results.challengeId, id)),
        db
            .select({
                id: schema.appeals.id,
                applicationId: schema.appeals.applicationId,
                reason: schema.appeals.reason,
                status: schema.appeals.status,
                companyReply: schema.appeals.companyReply,
                resolution: schema.appeals.resolution,
                resolvedAt: schema.appeals.resolvedAt,
                createdAt: schema.appeals.createdAt,
                studentName: schema.users.name,
                studentCode: schema.studentProfiles.studentCode,
            })
            .from(schema.appeals)
            .innerJoin(schema.applications, eq(schema.appeals.applicationId, schema.applications.id))
            .innerJoin(schema.studentProfiles, eq(schema.applications.studentId, schema.studentProfiles.id))
            .innerJoin(schema.users, eq(schema.studentProfiles.userId, schema.users.id))
            .where(eq(schema.appeals.challengeId, id))
            .orderBy(desc(schema.appeals.createdAt)),
    ]);

    const appIds = gradableApps.map((a) => a.id);

    const [scoreRows, interviewRows] =
        appIds.length > 0
            ? await Promise.all([
                  db
                      .select({
                          applicationId: schema.scores.applicationId,
                          criterionId: schema.scores.criterionId,
                          graderId: schema.scores.graderId,
                          score: schema.scores.score,
                      })
                      .from(schema.scores)
                      .where(inArray(schema.scores.applicationId, appIds)),
                  db
                      .select({
                          id: schema.interviews.id,
                          applicationId: schema.interviews.applicationId,
                          status: schema.interviews.status,
                          scheduledAt: schema.interviews.scheduledAt,
                      })
                      .from(schema.interviews)
                      .where(
                          and(
                              inArray(schema.interviews.applicationId, appIds),
                              inArray(schema.interviews.status, [
                                  "PROPOSED",
                                  "CONFIRMED",
                                  "RESCHEDULE_REQUESTED",
                                  "DONE",
                              ]),
                          ),
                      ),
              ])
            : [[], []];

    const appById = new Map(gradableApps.map((a) => [a.id, a]));
    const resultByApp = new Map(resultRows.map((r) => [r.applicationId, r]));
    const interviewByApp = new Map(interviewRows.map((iv) => [iv.applicationId, iv]));
    const criteriaNameById = new Map(criteria.map((c) => [c.id, c.name]));
    const disagreementsByApp = buildDisagreementsByApp(scoreRows, criteriaNameById);

    const rows: RankingRowItem[] = ranked.map((item) => {
        const app = appById.get(item.applicationId);
        const res = resultByApp.get(item.applicationId);
        const iv = interviewByApp.get(item.applicationId);

        return {
            applicationId: item.applicationId,
            rank: item.rank,
            total: item.total,
            perCriterion: item.perCriterion,
            submittedAt: item.submittedAt.toISOString(),
            studentName: app?.studentName ?? "Ứng viên",
            studentCode: app?.studentCode ?? null,
            status: app?.status ?? "GRADED",
            gradersCount: res?.gradersCount ?? 1,
            feedback: res?.feedback ?? "",
            disagreements: disagreementsByApp.get(item.applicationId) ?? [],
            activeInterview: iv
                ? {
                      id: iv.id,
                      status: iv.status,
                      scheduledAt: iv.scheduledAt.toISOString(),
                  }
                : null,
        };
    });

    const appeals: AppealRowItem[] = appealRows.map((a) => {
        const res = resultByApp.get(a.applicationId);
        return {
            id: a.id,
            applicationId: a.applicationId,
            studentName: a.studentName,
            studentCode: a.studentCode,
            rank: res?.rank ?? null,
            total: res ? Number(res.total) : null,
            reason: a.reason,
            status: a.status,
            companyReply: a.companyReply,
            resolution: a.resolution,
            resolvedAt: toIso(a.resolvedAt),
            createdAt: a.createdAt.toISOString(),
        };
    });

    const pendingGradingCount = gradableApps.filter((a) => a.status === "SUBMITTED").length;
    const selectedCount = gradableApps.filter((a) => a.status === "SELECTED").length;

    const computedResultsDueAt =
        challenge.resultsDueAt ??
        (challenge.submitDeadline ? addDays(new Date(challenge.submitDeadline), deadlineDays).toISOString() : null);

    const pageData: RankingPageData = {
        challenge: {
            ...challenge,
            resultsDueAt: computedResultsDueAt,
        },
        criteria,
        rows,
        appeals,
        pendingGradingCount,
        totalSubmittedCount: gradableApps.length,
        selectedCount,
        deadlineDays,
        canWrite,
        serverNowIso: new Date().toISOString(),
    };

    return <RankingView data={pageData} />;
}
