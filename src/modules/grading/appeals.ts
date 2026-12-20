import { and, eq, inArray } from "drizzle-orm";
import { addDays } from "@/lib/datetime";
import { schema, type Tx } from "@/lib/db";
import { newId } from "@/lib/ids";
import { moduleLogger } from "@/lib/logger";
import type { Actor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import { getSetting } from "@/modules/common/settings";
import { audit, lockById, notify, withTx, type AfterCommit } from "@/modules/common/tx";
import type { Clock } from "../common/types";
import { assertCompanyActor, assertCompanyMember, assertSchoolActor, assertStudentActor, assertUuidOrNotFound } from "./policy";

const log = moduleLogger("grading:appeals");

async function findStudentUserIdByApp(tx: Tx, applicationId: string): Promise<string | null> {
    const [row] = await tx
        .select({ userId: schema.studentProfiles.userId })
        .from(schema.applications)
        .innerJoin(schema.studentProfiles, eq(schema.studentProfiles.id, schema.applications.studentId))
        .where(eq(schema.applications.id, applicationId))
        .limit(1);
    return row?.userId ?? null;
}

async function notifyAppealSubmitted(
    tx: Tx,
    after: AfterCommit,
    challengeId: string,
    challengeTitle: string,
    appealId: string,
): Promise<void> {
    const [companyRecipients, schoolRecipients] = await Promise.all([
        tx
            .select({ userId: schema.companyMembers.userId })
            .from(schema.challenges)
            .innerJoin(schema.companyMembers, eq(schema.companyMembers.companyId, schema.challenges.companyId))
            .where(and(eq(schema.challenges.id, challengeId), inArray(schema.companyMembers.role, ["OWNER", "RECRUITER"]))),
        tx
            .select({ id: schema.users.id })
            .from(schema.users)
            .where(and(eq(schema.users.role, "SCHOOL"), eq(schema.users.status, "ACTIVE"))),
    ]);

    const userIds = new Set([...companyRecipients.map((r) => r.userId), ...schoolRecipients.map((r) => r.id)]);
    for (const userId of userIds) {
        await notify(tx, after, {
            userId,
            type: "APPEAL",
            title: `Có yêu cầu phúc tra mới cho "${challengeTitle}"`,
            body: "Sinh viên vừa gửi yêu cầu phúc tra kết quả chấm bài.",
            dedupeKey: `appeal_submitted:${appealId}:${userId}`,
        });
    }
}

async function createAppealInTx(
    tx: Tx,
    after: AfterCommit,
    actor: Actor,
    studentId: string,
    applicationId: string,
    reason: string,
    appealWindowDays: number,
    now: Date,
): Promise<string> {
    const app = await lockById(tx, schema.applications, applicationId);
    if (!app || app.studentId !== studentId) throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");

    const [[challenge], [result]] = await Promise.all([
        tx
            .select({ id: schema.challenges.id, title: schema.challenges.title, status: schema.challenges.status, resultsPublishedAt: schema.challenges.resultsPublishedAt })
            .from(schema.challenges)
            .where(eq(schema.challenges.id, app.challengeId))
            .limit(1),
        tx.select({ publishedAt: schema.results.publishedAt }).from(schema.results).where(eq(schema.results.applicationId, applicationId)).limit(1),
    ]);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");

    const publishedAt = result?.publishedAt ?? challenge.resultsPublishedAt;
    if (challenge.status !== "CLOSED" || !publishedAt) {
        throw new AppError("FORBIDDEN", "Chỉ được gửi phúc tra sau khi kết quả đã công bố");
    }
    const trimmedReason = reason.trim();
    if (trimmedReason.length === 0) {
        throw new AppError("VALIDATION", "Lý do phúc tra không được để trống", { reason: "Bắt buộc nhập lý do" });
    }
    if (now.getTime() > addDays(publishedAt, appealWindowDays).getTime()) {
        throw new AppError("DEADLINE_PASSED", "Đã quá thời hạn gửi yêu cầu phúc tra");
    }

    const newAppealId = newId();
    const inserted = await tx
        .insert(schema.appeals)
        .values({ id: newAppealId, applicationId, challengeId: challenge.id, reason: trimmedReason, status: "OPEN" })
        .onConflictDoNothing({ target: schema.appeals.applicationId })
        .returning({ id: schema.appeals.id });
    if (inserted.length === 0) throw new AppError("CONFLICT", "Bạn đã gửi yêu cầu phúc tra cho đơn này");

    await audit(tx, {
        actorId: actor.id,
        action: "appeal.submit",
        entityType: "appeal",
        entityId: newAppealId,
        after: { applicationId, challengeId: challenge.id, status: "OPEN" },
        requestId: actor.requestId,
    });
    await notifyAppealSubmitted(tx, after, challenge.id, challenge.title, newAppealId);
    return newAppealId;
}

export async function submitAppealImpl(
    actor: Actor,
    applicationId: string,
    reason: string,
    clock?: Clock,
): Promise<{ id: string }> {
    const studentId = assertStudentActor(actor);
    assertUuidOrNotFound(applicationId, "Không tìm thấy đơn ứng tuyển");
    const appealWindowDays = await getSetting("appeal.windowDays");

    log.info({ actorId: actor.id, applicationId, requestId: actor.requestId }, "submitAppeal started");
    const appealId = await withTx((tx, after) =>
        createAppealInTx(tx, after, actor, studentId, applicationId, reason, appealWindowDays, clock?.now ?? new Date()),
    );
    log.info({ actorId: actor.id, applicationId, appealId, requestId: actor.requestId }, "submitAppeal completed");
    return { id: appealId };
}

async function applyAppealReplyInTx(tx: Tx, after: AfterCommit, actor: Actor, appealId: string, reply: string): Promise<void> {
    const appeal = await lockById(tx, schema.appeals, appealId);
    if (!appeal) throw new AppError("NOT_FOUND", "Không tìm thấy yêu cầu phúc tra");

    const [challenge] = await tx
        .select({ id: schema.challenges.id, companyId: schema.challenges.companyId, title: schema.challenges.title })
        .from(schema.challenges)
        .where(eq(schema.challenges.id, appeal.challengeId))
        .limit(1);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy yêu cầu phúc tra");

    assertCompanyMember(actor, challenge.companyId, undefined, "Không tìm thấy yêu cầu phúc tra");

    const trimmedReply = reply.trim();
    if (trimmedReply.length === 0) {
        throw new AppError("VALIDATION", "Nội dung phản hồi không được để trống", { reply: "Bắt buộc nhập nội dung" });
    }
    if (appeal.status !== "OPEN") {
        throw new AppError("INVALID_TRANSITION", "Chỉ có thể trả lời phúc tra đang ở trạng thái OPEN");
    }

    await tx
        .update(schema.appeals)
        .set({ status: "COMPANY_REPLIED", companyReply: trimmedReply, updatedAt: new Date() })
        .where(eq(schema.appeals.id, appealId));

    await audit(tx, {
        actorId: actor.id,
        action: "appeal.reply",
        entityType: "appeal",
        entityId: appealId,
        before: { status: appeal.status },
        after: { status: "COMPANY_REPLIED" },
        requestId: actor.requestId,
    });

    const studentUserId = await findStudentUserIdByApp(tx, appeal.applicationId);
    if (studentUserId) {
        await notify(tx, after, {
            userId: studentUserId,
            type: "APPEAL",
            title: `Doanh nghiệp đã phản hồi phúc tra bài toán "${challenge.title}"`,
            body: "Nhà trường sẽ xem xét và đưa ra quyết định cuối cùng.",
            link: `/student/applications/${appeal.applicationId}/result`,
            dedupeKey: `appeal_replied:${appealId}`,
        });
    }
}

export async function replyAppealImpl(actor: Actor, appealId: string, reply: string): Promise<void> {
    assertCompanyActor(actor);
    assertUuidOrNotFound(appealId, "Không tìm thấy yêu cầu phúc tra");

    log.info({ actorId: actor.id, appealId, requestId: actor.requestId }, "replyAppeal started");
    await withTx((tx, after) => applyAppealReplyInTx(tx, after, actor, appealId, reply));
    log.info({ actorId: actor.id, appealId, requestId: actor.requestId }, "replyAppeal completed");
}

async function applyAppealResolutionInTx(
    tx: Tx,
    after: AfterCommit,
    actor: Actor,
    appealId: string,
    decision: "UPHELD" | "ADJUSTED",
    resolution: string,
): Promise<void> {
    const appeal = await lockById(tx, schema.appeals, appealId);
    if (!appeal) throw new AppError("NOT_FOUND", "Không tìm thấy yêu cầu phúc tra");

    const trimmedResolution = resolution.trim();
    if (trimmedResolution.length === 0) {
        throw new AppError("VALIDATION", "Nội dung quyết định phúc tra không được để trống", { resolution: "Bắt buộc nhập quyết định" });
    }
    if (appeal.status !== "OPEN" && appeal.status !== "COMPANY_REPLIED") {
        throw new AppError("INVALID_TRANSITION", "Yêu cầu phúc tra đã được xử lý trước đó");
    }

    const nextStatus = decision === "UPHELD" ? "RESOLVED_UPHELD" : "RESOLVED_ADJUSTED";
    const now = new Date();
    await tx
        .update(schema.appeals)
        .set({ status: nextStatus, resolution: trimmedResolution, resolvedBy: actor.id, resolvedAt: now, updatedAt: now })
        .where(eq(schema.appeals.id, appealId));

    await audit(tx, {
        actorId: actor.id,
        action: "appeal.resolve",
        entityType: "appeal",
        entityId: appealId,
        before: { status: appeal.status },
        after: { status: nextStatus, decision },
        requestId: actor.requestId,
    });

    const studentUserId = await findStudentUserIdByApp(tx, appeal.applicationId);
    if (studentUserId) {
        await notify(tx, after, {
            userId: studentUserId,
            type: "APPEAL",
            title: decision === "UPHELD" ? "Kết quả phúc tra: Giữ nguyên kết quả" : "Kết quả phúc tra: Đã điều chỉnh",
            body: trimmedResolution,
            link: `/student/applications/${appeal.applicationId}/result`,
            dedupeKey: `appeal_resolved:${appealId}`,
        });
    }
}

export async function resolveAppealImpl(
    actor: Actor,
    appealId: string,
    decision: "UPHELD" | "ADJUSTED",
    resolution: string,
): Promise<void> {
    assertSchoolActor(actor);
    assertUuidOrNotFound(appealId, "Không tìm thấy yêu cầu phúc tra");
    if (decision !== "UPHELD" && decision !== "ADJUSTED") {
        throw new AppError("VALIDATION", "Quyết định phúc tra không hợp lệ");
    }

    log.info({ actorId: actor.id, appealId, decision, requestId: actor.requestId }, "resolveAppeal started");
    await withTx((tx, after) => applyAppealResolutionInTx(tx, after, actor, appealId, decision, resolution));
    log.info({ actorId: actor.id, appealId, decision, requestId: actor.requestId }, "resolveAppeal completed");
}
