import type { Metadata } from "next";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { GradingListView } from "@/components/grading/grading-list-view";
import {
    GRADABLE_STATUSES,
    buildDisagreementsByApp,
    loadCompanyChallengeBase,
    makeAnonymousCode,
    toIso,
} from "@/components/grading/server-data";
import type { EligibleGraderItem, GradingListRow } from "@/components/grading/types";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { listMembers } from "@/modules/company/service";

interface PageProps {
    params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { id } = await params;
    const actor = await requirePageActor("COMPANY");
    try {
        const { challenge } = await loadCompanyChallengeBase(actor, id);
        return { title: `Chấm bài — ${challenge.title} | Doanh nghiệp` };
    } catch {
        return { title: "Chấm bài | Doanh nghiệp" };
    }
}

export default async function CompanyChallengeGradingListPage({ params }: PageProps) {
    const [actor, { id }] = await Promise.all([requirePageActor("COMPANY"), params]);
    const { challenge, companyId, memberRole, criteria } = await loadCompanyChallengeBase(actor, id);

    const canAssign = memberRole === "OWNER" || memberRole === "RECRUITER";
    // Chính sách ẩn danh: thành viên REVIEWER khi chấm trong giai đoạn GRADING không nhìn thấy tên/MSSV ứng viên.
    const anonymized = memberRole === "REVIEWER" && challenge.status === "GRADING";

    const [members, apps] = await Promise.all([
        listMembers(actor, companyId),
        db
            .select({
                id: schema.applications.id,
                status: schema.applications.status,
                submittedAt: schema.applications.submittedAt,
                createdAt: schema.applications.createdAt,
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
            .orderBy(asc(schema.applications.submittedAt), asc(schema.applications.createdAt)),
    ]);

    const eligibleGraders: EligibleGraderItem[] = members
        .filter((m) => m.status === "ACTIVE" && (m.role === "OWNER" || m.role === "REVIEWER"))
        .map((m) => ({
            userId: m.userId,
            name: m.name,
            email: m.email,
            role: m.role,
        }));

    const appIds = apps.map((a) => a.id);

    const [assignmentRows, versionRows, resultRows, scoreRows] =
        appIds.length > 0
            ? await Promise.all([
                  db
                      .select({
                          applicationId: schema.gradingAssignments.applicationId,
                          graderId: schema.gradingAssignments.graderId,
                          graderName: schema.users.name,
                          status: schema.gradingAssignments.status,
                          finishedAt: schema.gradingAssignments.finishedAt,
                      })
                      .from(schema.gradingAssignments)
                      .innerJoin(schema.users, eq(schema.gradingAssignments.graderId, schema.users.id))
                      .where(inArray(schema.gradingAssignments.applicationId, appIds))
                      .orderBy(asc(schema.gradingAssignments.createdAt)),
                  db
                      .select({
                          applicationId: schema.submissions.applicationId,
                          maxVersion: sql<number>`coalesce(max(${schema.submissions.version}), 1)::int`,
                      })
                      .from(schema.submissions)
                      .where(inArray(schema.submissions.applicationId, appIds))
                      .groupBy(schema.submissions.applicationId),
                  db
                      .select({
                          applicationId: schema.results.applicationId,
                          total: schema.results.total,
                          gradersCount: schema.results.gradersCount,
                      })
                      .from(schema.results)
                      .where(inArray(schema.results.applicationId, appIds)),
                  db
                      .select({
                          applicationId: schema.scores.applicationId,
                          criterionId: schema.scores.criterionId,
                          graderId: schema.scores.graderId,
                          score: schema.scores.score,
                      })
                      .from(schema.scores)
                      .where(inArray(schema.scores.applicationId, appIds)),
              ])
            : [[], [], [], []];

    const assignmentsByApp = new Map<string, GradingListRow["assignments"]>();
    for (const a of assignmentRows) {
        const list = assignmentsByApp.get(a.applicationId) ?? [];
        list.push({
            graderId: a.graderId,
            graderName: a.graderName,
            status: a.status,
            finishedAt: toIso(a.finishedAt),
        });
        assignmentsByApp.set(a.applicationId, list);
    }

    const versionByApp = new Map(versionRows.map((v) => [v.applicationId, v.maxVersion]));
    const resultByApp = new Map(
        resultRows.map((r) => [r.applicationId, { total: Number(r.total), gradersCount: r.gradersCount }]),
    );
    const criteriaNameById = new Map(criteria.map((c) => [c.id, c.name]));
    const disagreementsByApp = buildDisagreementsByApp(scoreRows, criteriaNameById);

    const rows: GradingListRow[] = apps.map((app, index) => {
        const assignments = assignmentsByApp.get(app.id) ?? [];
        const myAssignment = assignments.find((a) => a.graderId === actor.id);
        const res = resultByApp.get(app.id);

        return {
            applicationId: app.id,
            anonymousCode: makeAnonymousCode(index),
            studentName: anonymized ? null : app.studentName,
            studentCode: anonymized ? null : app.studentCode,
            status: app.status,
            submittedAt: toIso(app.submittedAt ?? app.createdAt),
            latestVersion: versionByApp.get(app.id) ?? 1,
            assignments,
            myAssignmentStatus: myAssignment ? myAssignment.status : null,
            totalScore: res ? res.total : null,
            gradersCount: res ? res.gradersCount : 0,
            disagreements: disagreementsByApp.get(app.id) ?? [],
        };
    });

    return (
        <GradingListView
            challenge={challenge}
            rows={rows}
            eligibleGraders={eligibleGraders}
            canAssign={canAssign}
            anonymized={anonymized}
            currentUserId={actor.id}
        />
    );
}
