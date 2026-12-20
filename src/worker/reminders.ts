import { and, eq, gt, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { formatDateTime } from "@/lib/datetime";
import { db, schema } from "@/lib/db";
import { moduleLogger } from "@/lib/logger";
import { notify, withTx } from "@/modules/common/tx";

const log = moduleLogger("worker:reminders");

const HOUR_MS = 3_600_000;
const WINDOW_72H_MS = 72 * HOUR_MS;
const WINDOW_24H_MS = 24 * HOUR_MS;

type ReminderBucket = "72h" | "24h";

interface ReminderCandidate {
    applicationId: string;
    userId: string;
    challengeTitle: string;
    submitDeadline: Date;
    bucket: ReminderBucket;
    dedupeKey: string;
}

function classifyBucket(submitDeadline: Date, now: Date): ReminderBucket | null {
    const remainingMs = submitDeadline.getTime() - now.getTime();
    if (remainingMs <= 0 || remainingMs > WINDOW_72H_MS) return null;
    return remainingMs <= WINDOW_24H_MS ? "24h" : "72h";
}

async function findDueCandidates(now: Date): Promise<ReminderCandidate[]> {
    const horizon = new Date(now.getTime() + WINDOW_72H_MS);
    const rows = await db
        .select({
            applicationId: schema.applications.id,
            userId: schema.studentProfiles.userId,
            challengeTitle: schema.challenges.title,
            submitDeadline: schema.challenges.submitDeadline,
        })
        .from(schema.applications)
        .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
        .innerJoin(schema.studentProfiles, eq(schema.applications.studentId, schema.studentProfiles.id))
        .innerJoin(schema.users, eq(schema.studentProfiles.userId, schema.users.id))
        .where(
            and(
                eq(schema.applications.status, "SHORTLISTED"),
                isNull(schema.applications.submittedAt),
                inArray(schema.challenges.status, ["SCREENING", "IN_PROGRESS"]),
                isNotNull(schema.challenges.submitDeadline),
                gt(schema.challenges.submitDeadline, now),
                lte(schema.challenges.submitDeadline, horizon),
                eq(schema.users.status, "ACTIVE"),
            ),
        );

    const candidates: ReminderCandidate[] = [];
    for (const r of rows) {
        if (!r.submitDeadline) continue;
        const bucket = classifyBucket(r.submitDeadline, now);
        if (!bucket) continue;
        candidates.push({
            applicationId: r.applicationId,
            userId: r.userId,
            challengeTitle: r.challengeTitle,
            submitDeadline: r.submitDeadline,
            bucket,
            dedupeKey: `deadline:${r.applicationId}:${bucket}`,
        });
    }
    return candidates;
}

async function filterUnsent(candidates: ReminderCandidate[]): Promise<ReminderCandidate[]> {
    if (candidates.length === 0) return [];
    const keys = candidates.map((c) => c.dedupeKey);
    const existing = await db
        .select({ userId: schema.notifications.userId, dedupeKey: schema.notifications.dedupeKey })
        .from(schema.notifications)
        .where(inArray(schema.notifications.dedupeKey, keys));
    const sentSet = new Set(existing.map((e) => `${e.userId}:${e.dedupeKey}`));
    return candidates.filter((c) => !sentSet.has(`${c.userId}:${c.dedupeKey}`));
}

/**
 * Nhắc hạn nộp bài trước 72 giờ và 24 giờ cho sinh viên SHORTLISTED chưa nộp.
 * Idempotent nhờ dedupeKey "deadline:<applicationId>:72h|24h" (kèm email qua notify).
 */
export async function sendDeadlineReminders(now: Date = new Date()): Promise<{ sent72h: number; sent24h: number }> {
    const candidates = await findDueCandidates(now);
    const pending = await filterUnsent(candidates);
    if (pending.length === 0) return { sent72h: 0, sent24h: 0 };

    let sent72h = 0;
    let sent24h = 0;

    await withTx(async (tx, after) => {
        for (const item of pending) {
            const hoursText = item.bucket === "24h" ? "24 giờ" : "72 giờ";
            const deadlineText = formatDateTime(item.submitDeadline);
            await notify(tx, after, {
                userId: item.userId,
                type: "DEADLINE_REMINDER",
                title: `Nhắc hạn nộp bài (còn dưới ${hoursText}): ${item.challengeTitle}`,
                body: `Bài toán "${item.challengeTitle}" sẽ hết hạn nộp vào ${deadlineText}. Vui lòng hoàn thành và nộp bài trước thời hạn.`,
                link: `/student/applications/${item.applicationId}`,
                dedupeKey: item.dedupeKey,
                email: true,
            });
            if (item.bucket === "24h") sent24h += 1;
            else sent72h += 1;
        }
    });

    log.info({ sent72h, sent24h }, "deadline reminders processed");
    return { sent72h, sent24h };
}
