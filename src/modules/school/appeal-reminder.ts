import { and, eq, inArray } from "drizzle-orm";
import { schema } from "@/lib/db";
import { moduleLogger } from "@/lib/logger";
import type { Actor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import { audit, lockById, notify, withTx } from "@/modules/common/tx";
import { assertSchoolActor, assertUuidOrNotFound } from "./policy";

const log = moduleLogger("school:appeal-reminder");

/** Nhà trường nhắc doanh nghiệp trả lời phúc tra đang chờ (mỗi người nhận tối đa một thông báo mỗi ngày). */
export async function requestAppealReply(actor: Actor, appealId: string): Promise<{ notified: number }> {
    assertSchoolActor(actor);
    assertUuidOrNotFound(appealId, "Không tìm thấy yêu cầu phúc tra");

    const result = await withTx(async (tx, after) => {
        const appeal = await lockById(tx, schema.appeals, appealId);
        if (!appeal) throw new AppError("NOT_FOUND", "Không tìm thấy yêu cầu phúc tra");
        if (appeal.status !== "OPEN") {
            throw new AppError("INVALID_TRANSITION", "Chỉ nhắc được khi doanh nghiệp chưa trả lời phúc tra");
        }

        const [challenge] = await tx
            .select({ id: schema.challenges.id, title: schema.challenges.title, companyId: schema.challenges.companyId })
            .from(schema.challenges)
            .where(eq(schema.challenges.id, appeal.challengeId))
            .limit(1);
        if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán của phúc tra");

        const recipients = await tx
            .select({ userId: schema.companyMembers.userId })
            .from(schema.companyMembers)
            .where(and(eq(schema.companyMembers.companyId, challenge.companyId), inArray(schema.companyMembers.role, ["OWNER", "RECRUITER"])));
        if (recipients.length === 0) throw new AppError("CONFLICT", "Doanh nghiệp chưa có người nhận thông báo");

        const day = new Date().toISOString().slice(0, 10);
        for (const r of recipients) {
            await notify(tx, after, {
                userId: r.userId,
                type: "APPEAL",
                title: `Nhà trường nhắc trả lời phúc tra bài toán "${challenge.title}"`,
                body: "Một sinh viên đang chờ doanh nghiệp phản hồi yêu cầu phúc tra.",
                link: `/company/challenges/${challenge.id}`,
                dedupeKey: `appeal_reply_request:${appealId}:${r.userId}:${day}`,
            });
        }

        await audit(tx, {
            actorId: actor.id,
            action: "appeal.request_reply",
            entityType: "appeal",
            entityId: appealId,
            after: { recipients: recipients.length },
            requestId: actor.requestId,
        });
        return { notified: recipients.length };
    });

    log.info({ actorId: actor.id, appealId, notified: result.notified, requestId: actor.requestId }, "appeal reply requested");
    return result;
}
