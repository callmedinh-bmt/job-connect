import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { addDays } from "@/lib/datetime";
import { schema, type Tx } from "@/lib/db";
import { moduleLogger } from "@/lib/logger";
import type { Actor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import { getSetting } from "@/modules/common/settings";
import { assertApplicationTransition, assertChallengeTransition } from "@/modules/common/state-machine";
import { audit, invalidatePublicCache, lockById, notify, recordApplicationStatus, withTx, type AfterCommit } from "@/modules/common/tx";
import type { Clock } from "../common/types";
import { replyAppealImpl, resolveAppealImpl, submitAppealImpl } from "./appeals";
import { saveScoresSchema, type SaveScoresInput } from "./dto";
import { assertCompanyActor, assertCompanyMember, assertUuidOrNotFound, isUuid } from "./policy";
import { queryRanking, queryStudentResult } from "./queries";
import { aggregateScores, detectDisagreement, rankSubmissions, type CriterionDef, type RankInput } from "./scoring";

const log = moduleLogger("grading");
const GRADABLE_APP_STATUSES = ["SUBMITTED", "GRADED", "INTERVIEW", "SELECTED", "NOT_SELECTED"] as const;

function collectDisagreements(entries: { criterionId: string; graderId: string; score: number }[]): { criterionId: string; diff: number }[] {
    const raw = detectDisagreement(entries, 3);
    const maxDiffByCrit = new Map<string, number>();
    for (const d of raw) {
        const prev = maxDiffByCrit.get(d.criterionId) ?? 0;
        if (d.diff > prev) maxDiffByCrit.set(d.criterionId, d.diff);
    }
    return [...maxDiffByCrit.entries()].map(([criterionId, diff]) => ({ criterionId, diff }));
}

async function validateGraderMembers(tx: Tx, companyId: string, graderIds: string[]): Promise<void> {
    const members = await tx
        .select({ userId: schema.companyMembers.userId })
        .from(schema.companyMembers)
        .where(
            and(
                eq(schema.companyMembers.companyId, companyId),
                inArray(schema.companyMembers.userId, graderIds),
                inArray(schema.companyMembers.role, ["OWNER", "REVIEWER"]),
            ),
        );
    if (members.length !== graderIds.length) {
        throw new AppError("VALIDATION", "Mọi người chấm phải là thành viên vai trò OWNER hoặc REVIEWER của công ty");
    }
}

async function upsertAggregatedResult(
    tx: Tx,
    challengeId: string,
    applicationId: string,
    criteria: { id: string; name: string; weight: number; category: string; position: number }[],
    doneGraderIds: Set<string>,
    allScores: { criterionId: string; graderId: string; score: string }[],
) {
    const criteriaDefs: CriterionDef[] = criteria.map((c) => ({ id: c.id, weight: c.weight, position: c.position }));
    const scoreEntries = allScores
        .filter((s) => doneGraderIds.has(s.graderId))
        .map((s) => ({ criterionId: s.criterionId, graderId: s.graderId, score: Number(s.score) }));

    const agg = aggregateScores(criteriaDefs, scoreEntries);
    const avgByCrit = new Map(agg.perCriterion.map((p) => [p.criterionId, p.avg]));
    const breakdown = criteria.map((c) => ({
        criterionId: c.id,
        name: c.name,
        weight: c.weight,
        category: c.category,
        avg: avgByCrit.get(c.id) ?? 0,
    }));

    const now = new Date();
    await tx
        .insert(schema.results)
        .values({ applicationId, challengeId, total: agg.total.toFixed(2), breakdown, gradersCount: agg.gradersCount })
        .onConflictDoUpdate({
            target: schema.results.applicationId,
            set: { total: agg.total.toFixed(2), breakdown, gradersCount: agg.gradersCount, updatedAt: now },
        });

    return { total: agg.total, disagreements: collectDisagreements(scoreEntries) };
}

async function notifyPublishedStudents(
    tx: Tx,
    after: AfterCommit,
    challengeId: string,
    challengeTitle: string,
    apps: { id: string; studentId: string }[],
): Promise<void> {
    if (apps.length === 0) return;
    const studentIds = [...new Set(apps.map((a) => a.studentId))];
    const profiles = await tx
        .select({ id: schema.studentProfiles.id, userId: schema.studentProfiles.userId })
        .from(schema.studentProfiles)
        .where(inArray(schema.studentProfiles.id, studentIds));
    const userByStudent = new Map(profiles.map((p) => [p.id, p.userId]));

    for (const app of apps) {
        const userId = userByStudent.get(app.studentId);
        if (!userId) continue;
        await notify(tx, after, {
            userId,
            type: "RESULT_PUBLISHED",
            title: `Kết quả bài toán "${challengeTitle}" đã được công bố`,
            body: "Bạn đã có thể xem điểm chi tiết, nhận xét và thứ hạng của mình.",
            link: `/student/applications/${app.id}/result`,
            dedupeKey: `result_published:${challengeId}:${app.id}`,
        });
    }
}

async function assignGradersInTx(tx: Tx, after: AfterCommit, actor: Actor, challengeId: string, graderIds: string[]): Promise<number> {
    const challenge = await lockById(tx, schema.challenges, challengeId);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    assertCompanyMember(actor, challenge.companyId, ["OWNER", "RECRUITER"]);
    if (challenge.status !== "GRADING") {
        throw new AppError("INVALID_TRANSITION", "Chỉ được phân công người chấm khi bài toán ở trạng thái GRADING");
    }
    if (graderIds.length === 0 || graderIds.some((id) => !isUuid(id))) {
        throw new AppError("VALIDATION", "Danh sách người chấm không hợp lệ");
    }
    await validateGraderMembers(tx, challenge.companyId, graderIds);

    const apps = await tx
        .select({ id: schema.applications.id })
        .from(schema.applications)
        .where(and(eq(schema.applications.challengeId, challengeId), inArray(schema.applications.status, [...GRADABLE_APP_STATUSES])))
        .orderBy(asc(schema.applications.id))
        .for("update");
    if (apps.length === 0) return 0;

    const rows = apps.flatMap((a) => graderIds.map((graderId) => ({ challengeId, applicationId: a.id, graderId, status: "PENDING" as const })));
    const inserted = await tx
        .insert(schema.gradingAssignments)
        .values(rows)
        .onConflictDoNothing({ target: [schema.gradingAssignments.applicationId, schema.gradingAssignments.graderId] })
        .returning({ id: schema.gradingAssignments.id, graderId: schema.gradingAssignments.graderId });

    if (inserted.length === 0) return 0;

    for (const graderId of new Set(inserted.map((r) => r.graderId))) {
        await notify(tx, after, {
            userId: graderId,
            type: "GRADING_ASSIGNED",
            title: `Bạn được phân công chấm bài "${challenge.title}"`,
            body: "Vui lòng vào khu vực chấm điểm để hoàn tất đánh giá các bài nộp.",
            link: `/company/challenges/${challengeId}/grading`,
            dedupeKey: `grading_assigned:${challengeId}:${graderId}`,
        });
    }
    await audit(tx, {
        actorId: actor.id,
        action: "grading.assign",
        entityType: "challenge",
        entityId: challengeId,
        after: { graderIds, assigned: inserted.length },
        requestId: actor.requestId,
    });
    return inserted.length;
}

/**
 * ===== Chấm điểm (COMPANY) =====
 * assignGraders: OWNER|RECRUITER của công ty; challenge phải GRADING; graderIds phải là thành viên công ty vai trò OWNER hoặc REVIEWER (không thì VALIDATION);
 *   tạo grading_assignments cho mỗi (đơn SUBMITTED hoặc sau đó × grader), idempotent (chạy lại không trùng).
 * saveScores: chỉ grader đã được phân công cho đơn đó (không thì FORBIDDEN); challenge GRADING; mọi điểm 0..10 bước 0,5; criterionId thuộc challenge;
 *   lưu/ghi đè theo (đơn, tiêu chí, grader) — cho phép lưu một phần (tự lưu); lưu submissionVersion = phiên bản cuối. Không cho sửa sau khi assignment DONE (CONFLICT).
 * finishAssignment: cần grader đã chấm đủ mọi tiêu chí (VALIDATION nêu tiêu chí thiếu); assignment → DONE. Khi mọi assignment của đơn DONE:
 *   đơn SUBMITTED → GRADED và upsert results (total theo scoring.aggregateScores, breakdown theo tiêu chí, gradersCount). Trả { appGraded, disagreements } (cảnh báo lệch >= 3 điểm).
 * getRanking: thành viên công ty; trả danh sách đã xếp hạng theo scoring.rankSubmissions (total, điểm từng tiêu chí, submittedAt).
 * selectCandidates: OWNER|RECRUITER; đơn GRADED hoặc INTERVIEW → SELECTED; KHÓA challenge, số SELECTED tổng không vượt positions (QUOTA_EXCEEDED, all-or-nothing).
 * publishResults: OWNER|RECRUITER; challenge GRADING; mọi đơn đã nộp (SUBMITTED trở đi) phải đã GRADED trở lên (còn đơn SUBMITTED chưa chấm xong → VALIDATION nêu số lượng);
 *   đơn GRADED/INTERVIEW chưa được chọn → NOT_SELECTED; ghi results.rank (competition ranking) + publishedAt + feedback; challenge → CLOSED, đặt resultsPublishedAt;
 *   đặt retentionExpiresAt = publishedAt + appeal.windowDays + RETENTION_DAYS cho đơn không SELECTED và retainConsent=false; thông báo từng sinh viên đã nộp. Chỉ một lần (lần hai → INVALID_TRANSITION).
 */
export async function assignGraders(actor: Actor, challengeId: string, graderIds: string[]): Promise<{ assigned: number }> {
    assertCompanyActor(actor);
    assertUuidOrNotFound(challengeId, "Không tìm thấy bài toán");

    const uniqueGraderIds = [...new Set(graderIds)];
    log.info({ actorId: actor.id, challengeId, graderCount: uniqueGraderIds.length, requestId: actor.requestId }, "assignGraders started");
    const assigned = await withTx((tx, after) => assignGradersInTx(tx, after, actor, challengeId, uniqueGraderIds));
    log.info({ actorId: actor.id, challengeId, assigned, requestId: actor.requestId }, "assignGraders completed");
    return { assigned };
}

async function saveScoresInTx(tx: Tx, actor: Actor, applicationId: string, entries: SaveScoresInput["entries"]): Promise<void> {
    const [appRow] = await tx
        .select({ id: schema.applications.id, challengeId: schema.applications.challengeId })
        .from(schema.applications)
        .where(eq(schema.applications.id, applicationId))
        .limit(1);
    if (!appRow) throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");

    const [challenge] = await tx
        .select({ id: schema.challenges.id, companyId: schema.challenges.companyId, status: schema.challenges.status })
        .from(schema.challenges)
        .where(eq(schema.challenges.id, appRow.challengeId))
        .limit(1);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");

    assertCompanyMember(actor, challenge.companyId, undefined, "Không tìm thấy đơn ứng tuyển");

    const [assignment] = await tx
        .select()
        .from(schema.gradingAssignments)
        .where(and(eq(schema.gradingAssignments.applicationId, applicationId), eq(schema.gradingAssignments.graderId, actor.id)))
        .for("update")
        .limit(1);
    if (!assignment) throw new AppError("FORBIDDEN", "Bạn chưa được phân công chấm đơn này");
    if (assignment.status === "DONE") throw new AppError("CONFLICT", "Phiếu chấm đã hoàn tất, không thể chỉnh sửa");
    if (challenge.status !== "GRADING") throw new AppError("INVALID_TRANSITION", "Bài toán không ở trạng thái chấm điểm");

    const criteriaRows = await tx
        .select({ id: schema.challengeCriteria.id })
        .from(schema.challengeCriteria)
        .where(eq(schema.challengeCriteria.challengeId, challenge.id));
    const validIds = new Set(criteriaRows.map((c) => c.id));
    if (entries.some((e) => !validIds.has(e.criterionId))) {
        throw new AppError("VALIDATION", "Tiêu chí không thuộc bài toán này");
    }

    const [latestSub] = await tx
        .select({ version: schema.submissions.version })
        .from(schema.submissions)
        .where(eq(schema.submissions.applicationId, applicationId))
        .orderBy(desc(schema.submissions.version))
        .limit(1);
    const submissionVersion = latestSub?.version ?? 1;
    const now = new Date();

    await tx
        .insert(schema.scores)
        .values(entries.map((e) => ({ applicationId, criterionId: e.criterionId, graderId: actor.id, score: e.score.toFixed(1), comment: e.comment, submissionVersion })))
        .onConflictDoUpdate({
            target: [schema.scores.applicationId, schema.scores.criterionId, schema.scores.graderId],
            set: { score: sql`excluded.score`, comment: sql`excluded.comment`, submissionVersion: sql`excluded.submission_version`, updatedAt: now },
        });
}

export async function saveScores(actor: Actor, applicationId: string, input: SaveScoresInput): Promise<void> {
    assertCompanyActor(actor);
    assertUuidOrNotFound(applicationId, "Không tìm thấy đơn ứng tuyển");

    const parsed = saveScoresSchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", parsed.error.issues[0]?.message ?? "Dữ liệu chấm điểm không hợp lệ");
    }
    if (new Set(parsed.data.entries.map((e) => e.criterionId)).size !== parsed.data.entries.length) {
        throw new AppError("VALIDATION", "Không được gửi trùng tiêu chí trong cùng một lần lưu");
    }

    log.info({ actorId: actor.id, applicationId, entries: parsed.data.entries.length, requestId: actor.requestId }, "saveScores started");
    await withTx((tx) => saveScoresInTx(tx, actor, applicationId, parsed.data.entries));
}

async function finishAssignmentInTx(
    tx: Tx,
    actor: Actor,
    applicationId: string,
): Promise<{ appGraded: boolean; disagreements: { criterionId: string; diff: number }[] }> {
    const app = await lockById(tx, schema.applications, applicationId);
    if (!app) throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");

    const [challenge] = await tx
        .select({ id: schema.challenges.id, companyId: schema.challenges.companyId, status: schema.challenges.status })
        .from(schema.challenges)
        .where(eq(schema.challenges.id, app.challengeId))
        .limit(1);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    assertCompanyMember(actor, challenge.companyId, undefined, "Không tìm thấy đơn ứng tuyển");

    const assignments = await tx
        .select()
        .from(schema.gradingAssignments)
        .where(eq(schema.gradingAssignments.applicationId, applicationId))
        .orderBy(asc(schema.gradingAssignments.id))
        .for("update");
    const myAssignment = assignments.find((a) => a.graderId === actor.id);
    if (!myAssignment) throw new AppError("FORBIDDEN", "Bạn chưa được phân công chấm đơn này");
    if (challenge.status !== "GRADING") throw new AppError("INVALID_TRANSITION", "Bài toán không ở trạng thái chấm điểm");

    const [criteria, allScores] = await Promise.all([
        tx
            .select({ id: schema.challengeCriteria.id, name: schema.challengeCriteria.name, weight: schema.challengeCriteria.weight, category: schema.challengeCriteria.category, position: schema.challengeCriteria.position })
            .from(schema.challengeCriteria)
            .where(eq(schema.challengeCriteria.challengeId, challenge.id))
            .orderBy(asc(schema.challengeCriteria.position)),
        tx
            .select({ criterionId: schema.scores.criterionId, graderId: schema.scores.graderId, score: schema.scores.score })
            .from(schema.scores)
            .where(eq(schema.scores.applicationId, applicationId)),
    ]);

    const myScoredIds = new Set(allScores.filter((s) => s.graderId === actor.id).map((s) => s.criterionId));
    const missing = criteria.filter((c) => !myScoredIds.has(c.id));
    if (missing.length > 0) {
        const fields = Object.fromEntries(missing.map((c) => [c.id, `Chưa chấm tiêu chí ${c.name}`]));
        throw new AppError("VALIDATION", `Chưa chấm đủ tiêu chí: ${missing.map((c) => c.name).join(", ")}`, fields);
    }

    const now = new Date();
    if (myAssignment.status !== "DONE") {
        await tx.update(schema.gradingAssignments).set({ status: "DONE", finishedAt: now, updatedAt: now }).where(eq(schema.gradingAssignments.id, myAssignment.id));
    }

    const allDone = assignments.every((a) => a.id === myAssignment.id || a.status === "DONE");
    if (!allDone) {
        await audit(tx, { actorId: actor.id, action: "grading.finish_assignment", entityType: "application", entityId: applicationId, after: { appGraded: false }, requestId: actor.requestId });
        return { appGraded: false, disagreements: [] };
    }

    const doneGraderIds = new Set(assignments.map((a) => a.graderId));
    const { total, disagreements } = await upsertAggregatedResult(tx, challenge.id, applicationId, criteria, doneGraderIds, allScores);
    if (app.status === "SUBMITTED") {
        await tx.update(schema.applications).set({ status: "GRADED", updatedAt: now }).where(eq(schema.applications.id, applicationId));
        await recordApplicationStatus(tx, applicationId, "SUBMITTED", "GRADED", actor.id);
    }
    await audit(tx, { actorId: actor.id, action: "grading.finish_assignment", entityType: "application", entityId: applicationId, after: { appGraded: true, total, disagreements }, requestId: actor.requestId });
    return { appGraded: true, disagreements };
}

export async function finishAssignment(
    actor: Actor,
    applicationId: string,
): Promise<{ appGraded: boolean; disagreements: { criterionId: string; diff: number }[] }> {
    assertCompanyActor(actor);
    assertUuidOrNotFound(applicationId, "Không tìm thấy đơn ứng tuyển");

    log.info({ actorId: actor.id, applicationId, requestId: actor.requestId }, "finishAssignment started");
    const result = await withTx((tx) => finishAssignmentInTx(tx, actor, applicationId));
    log.info({ actorId: actor.id, applicationId, appGraded: result.appGraded, requestId: actor.requestId }, "finishAssignment completed");
    return result;
}

export async function getRanking(
    actor: Actor,
    challengeId: string,
): Promise<{ applicationId: string; rank: number; total: number; perCriterion: Record<string, number>; submittedAt: Date }[]> {
    return queryRanking(actor, challengeId);
}

async function selectCandidatesInTx(tx: Tx, actor: Actor, challengeId: string, uniqueAppIds: string[]): Promise<number> {
    const challenge = await lockById(tx, schema.challenges, challengeId);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    assertCompanyMember(actor, challenge.companyId, ["OWNER", "RECRUITER"]);
    if (challenge.status !== "GRADING") {
        throw new AppError("INVALID_TRANSITION", "Chỉ được chọn ứng viên khi bài toán ở trạng thái GRADING");
    }

    const [selectedRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.applications)
        .where(and(eq(schema.applications.challengeId, challengeId), eq(schema.applications.status, "SELECTED")));

    const targetApps = await tx
        .select()
        .from(schema.applications)
        .where(and(eq(schema.applications.challengeId, challengeId), inArray(schema.applications.id, uniqueAppIds)))
        .orderBy(asc(schema.applications.id))
        .for("update");
    if (targetApps.length !== uniqueAppIds.length) {
        throw new AppError("NOT_FOUND", "Không tìm thấy một hoặc nhiều đơn ứng tuyển trong bài toán này");
    }

    for (const app of targetApps) assertApplicationTransition(app.status, "SELECTED");
    if ((selectedRow?.count ?? 0) + targetApps.length > challenge.positions) {
        throw new AppError("QUOTA_EXCEEDED", `Tổng số ứng viên được chọn không được vượt quá ${challenge.positions} vị trí`);
    }

    const now = new Date();
    await tx.update(schema.applications).set({ status: "SELECTED", decidedAt: now, updatedAt: now }).where(inArray(schema.applications.id, uniqueAppIds));
    for (const app of targetApps) await recordApplicationStatus(tx, app.id, app.status, "SELECTED", actor.id);

    await audit(tx, {
        actorId: actor.id,
        action: "grading.select",
        entityType: "challenge",
        entityId: challengeId,
        after: { applicationIds: uniqueAppIds, selected: targetApps.length },
        requestId: actor.requestId,
    });
    return targetApps.length;
}

export async function selectCandidates(actor: Actor, challengeId: string, applicationIds: string[]): Promise<{ selected: number }> {
    assertCompanyActor(actor);
    assertUuidOrNotFound(challengeId, "Không tìm thấy bài toán");

    const uniqueAppIds = [...new Set(applicationIds)];
    if (uniqueAppIds.length === 0 || uniqueAppIds.some((id) => !isUuid(id))) {
        throw new AppError("VALIDATION", "Danh sách ứng viên được chọn không hợp lệ");
    }

    log.info({ actorId: actor.id, challengeId, count: uniqueAppIds.length, requestId: actor.requestId }, "selectCandidates started");
    const selected = await withTx((tx) => selectCandidatesInTx(tx, actor, challengeId, uniqueAppIds));
    log.info({ actorId: actor.id, challengeId, selected, requestId: actor.requestId }, "selectCandidates completed");
    return { selected };
}

async function computePublishedRankings(
    tx: Tx,
    challengeId: string,
    apps: { id: string; submittedAt: Date | null; createdAt: Date }[],
) {
    const [criteriaRows, resultRows] = await Promise.all([
        tx
            .select({ id: schema.challengeCriteria.id, weight: schema.challengeCriteria.weight, position: schema.challengeCriteria.position })
            .from(schema.challengeCriteria)
            .where(eq(schema.challengeCriteria.challengeId, challengeId))
            .orderBy(asc(schema.challengeCriteria.position)),
        tx
            .select({ applicationId: schema.results.applicationId, total: schema.results.total, breakdown: schema.results.breakdown, feedback: schema.results.feedback })
            .from(schema.results)
            .where(eq(schema.results.challengeId, challengeId)),
    ]);

    const resultByApp = new Map(resultRows.map((r) => [r.applicationId, r]));
    const criteriaDefs: CriterionDef[] = criteriaRows.map((c) => ({ id: c.id, weight: c.weight, position: c.position }));
    const rankInputs: RankInput[] = apps.map((app) => {
        const res = resultByApp.get(app.id);
        if (!res) throw new AppError("VALIDATION", `Đơn ${app.id} chưa có kết quả chấm điểm`);
        return {
            applicationId: app.id,
            total: Number(res.total),
            perCriterion: Object.fromEntries(res.breakdown.map((b) => [b.criterionId, b.avg])),
            submittedAt: app.submittedAt ?? app.createdAt,
        };
    });

    return { ranked: rankSubmissions(rankInputs, criteriaDefs), resultByApp };
}

async function publishResultsInTx(
    tx: Tx,
    after: AfterCommit,
    actor: Actor,
    challengeId: string,
    feedback: Record<string, string> | undefined,
    publishedAt: Date,
    retentionExpiresAt: Date,
): Promise<number> {
    const challenge = await lockById(tx, schema.challenges, challengeId);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    assertCompanyMember(actor, challenge.companyId, ["OWNER", "RECRUITER"]);
    assertChallengeTransition(challenge.status, "CLOSED");
    if (challenge.resultsPublishedAt !== null) throw new AppError("INVALID_TRANSITION", "Kết quả bài toán đã được công bố");

    const apps = await tx
        .select()
        .from(schema.applications)
        .where(and(eq(schema.applications.challengeId, challengeId), inArray(schema.applications.status, [...GRADABLE_APP_STATUSES])))
        .orderBy(asc(schema.applications.id))
        .for("update");

    const pendingCount = apps.filter((a) => a.status === "SUBMITTED").length;
    if (pendingCount > 0) throw new AppError("VALIDATION", `Còn ${pendingCount} bài nộp chưa chấm xong, chưa thể công bố kết quả`);

    const { ranked, resultByApp } = await computePublishedRankings(tx, challengeId, apps);

    await tx.update(schema.challenges).set({ status: "CLOSED", resultsPublishedAt: publishedAt, updatedAt: publishedAt }).where(eq(schema.challenges.id, challengeId));

    for (const item of ranked) {
        const nextFeedback = feedback?.[item.applicationId]?.trim() ?? resultByApp.get(item.applicationId)?.feedback ?? "";
        await tx.update(schema.results).set({ rank: item.rank, publishedAt, feedback: nextFeedback, updatedAt: publishedAt }).where(eq(schema.results.applicationId, item.applicationId));
    }

    for (const app of apps) {
        if (app.status !== "GRADED" && app.status !== "INTERVIEW") continue;
        await tx
            .update(schema.applications)
            .set({ status: "NOT_SELECTED", decidedAt: publishedAt, retentionExpiresAt: app.retainConsent ? null : retentionExpiresAt, updatedAt: publishedAt })
            .where(eq(schema.applications.id, app.id));
        await recordApplicationStatus(tx, app.id, app.status, "NOT_SELECTED", actor.id);
    }

    await notifyPublishedStudents(tx, after, challengeId, challenge.title, apps);
    await audit(tx, {
        actorId: actor.id,
        action: "grading.publish",
        entityType: "challenge",
        entityId: challengeId,
        before: { status: challenge.status },
        after: { status: "CLOSED", published: ranked.length, resultsPublishedAt: publishedAt.toISOString() },
        requestId: actor.requestId,
    });
    after.push(() => invalidatePublicCache());
    return ranked.length;
}

export async function publishResults(
    actor: Actor,
    challengeId: string,
    feedback?: Record<string, string>,
    clock?: Clock,
): Promise<{ published: number }> {
    assertCompanyActor(actor);
    assertUuidOrNotFound(challengeId, "Không tìm thấy bài toán");

    const [appealWindowDays, retentionDays] = await Promise.all([getSetting("appeal.windowDays"), getSetting("retention.days")]);
    const publishedAt = clock?.now ?? new Date();
    const retentionExpiresAt = addDays(publishedAt, appealWindowDays + retentionDays);

    log.info({ actorId: actor.id, challengeId, requestId: actor.requestId }, "publishResults started");
    const published = await withTx((tx, after) => publishResultsInTx(tx, after, actor, challengeId, feedback, publishedAt, retentionExpiresAt));
    log.info({ actorId: actor.id, challengeId, published, requestId: actor.requestId }, "publishResults completed");
    return { published };
}

/**
 * ===== Kết quả cho sinh viên =====
 * getStudentResult: chỉ sinh viên chủ đơn VÀ chỉ sau khi công bố (trước đó FORBIDDEN). Trả điểm từng tiêu chí, nhận xét, total, rank, tổng số người nộp,
 * và phân bố điểm ẩn danh (mảng đếm theo khoảng điểm 0-10), điểm trung bình. KHÔNG trả tên, id, bài của người khác.
 * submitAppeal: sinh viên chủ đơn, đã công bố, trong appeal.windowDays (5) ngày kể từ publishedAt (quá hạn → DEADLINE_PASSED), chỉ một lần (CONFLICT). reason bắt buộc.
 * replyAppeal: COMPANY thành viên công ty của bài; appeal OPEN → COMPANY_REPLIED.
 * resolveAppeal: SCHOOL; decision UPHELD|ADJUSTED kèm resolution bắt buộc; ghi audit. Trả OPEN/COMPANY_REPLIED → RESOLVED_*.
 */
export async function getStudentResult(actor: Actor, applicationId: string): Promise<Record<string, unknown>> {
    return queryStudentResult(actor, applicationId);
}

export async function submitAppeal(actor: Actor, applicationId: string, reason: string, clock?: Clock): Promise<{ id: string }> {
    return submitAppealImpl(actor, applicationId, reason, clock);
}

export async function replyAppeal(actor: Actor, appealId: string, reply: string): Promise<void> {
    return replyAppealImpl(actor, appealId, reply);
}

export async function resolveAppeal(actor: Actor, appealId: string, decision: "UPHELD" | "ADJUSTED", resolution: string): Promise<void> {
    return resolveAppealImpl(actor, appealId, decision, resolution);
}
