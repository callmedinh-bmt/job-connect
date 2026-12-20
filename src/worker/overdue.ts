import { and, eq, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { formatDateTime } from "@/lib/datetime";
import { db, schema } from "@/lib/db";
import { moduleLogger } from "@/lib/logger";
import { notify, withTx } from "@/modules/common/tx";

const log = moduleLogger("worker:overdue");

interface OverdueChallenge {
    id: string;
    companyId: string;
    title: string;
    resultsDueAt: Date;
}

async function loadOverdueChallenges(now: Date): Promise<OverdueChallenge[]> {
    const rows = await db
        .select({
            id: schema.challenges.id,
            companyId: schema.challenges.companyId,
            title: schema.challenges.title,
            resultsDueAt: schema.challenges.resultsDueAt,
        })
        .from(schema.challenges)
        .where(
            and(
                eq(schema.challenges.status, "GRADING"),
                isNotNull(schema.challenges.resultsDueAt),
                lt(schema.challenges.resultsDueAt, now),
                isNull(schema.challenges.resultsPublishedAt),
            ),
        );
    return rows.filter((r): r is OverdueChallenge => r.resultsDueAt !== null);
}

async function loadRecipients(companyIds: string[]) {
    const [members, schoolUsers] = await Promise.all([
        db
            .select({ companyId: schema.companyMembers.companyId, userId: schema.companyMembers.userId })
            .from(schema.companyMembers)
            .innerJoin(schema.users, eq(schema.companyMembers.userId, schema.users.id))
            .where(and(inArray(schema.companyMembers.companyId, companyIds), eq(schema.users.status, "ACTIVE"))),
        db
            .select({ id: schema.users.id })
            .from(schema.users)
            .where(and(eq(schema.users.role, "SCHOOL"), eq(schema.users.status, "ACTIVE"))),
    ]);

    const membersByCompany = new Map<string, string[]>();
    for (const m of members) {
        const list = membersByCompany.get(m.companyId) ?? [];
        list.push(m.userId);
        membersByCompany.set(m.companyId, list);
    }
    return { membersByCompany, schoolUserIds: schoolUsers.map((u) => u.id) };
}

/**
 * Cảnh báo trễ công bố kết quả cho các bài toán GRADING có resultsDueAt < now và chưa công bố.
 * Gửi một lần tới toàn bộ thành viên doanh nghiệp và cán bộ nhà trường (dedupeKey "overdue:<challengeId>").
 */
export async function alertOverdueResults(now: Date = new Date()): Promise<{ alertedChallenges: number; notificationsQueued: number }> {
    const overdue = await loadOverdueChallenges(now);
    if (overdue.length === 0) return { alertedChallenges: 0, notificationsQueued: 0 };

    const dedupeKeys = overdue.map((c) => `overdue:${c.id}`);
    const existing = await db
        .select({ userId: schema.notifications.userId, dedupeKey: schema.notifications.dedupeKey })
        .from(schema.notifications)
        .where(inArray(schema.notifications.dedupeKey, dedupeKeys));
    const alreadySent = new Set(existing.map((e) => `${e.userId}:${e.dedupeKey}`));

    const companyIds = [...new Set(overdue.map((c) => c.companyId))];
    const { membersByCompany, schoolUserIds } = await loadRecipients(companyIds);

    let alertedChallenges = 0;
    let notificationsQueued = 0;

    await withTx(async (tx, after) => {
        for (const ch of overdue) {
            const dedupeKey = `overdue:${ch.id}`;
            const dueText = formatDateTime(ch.resultsDueAt);
            const companyUsers = membersByCompany.get(ch.companyId) ?? [];
            let sentForChallenge = false;

            for (const userId of companyUsers) {
                if (alreadySent.has(`${userId}:${dedupeKey}`)) continue;
                await notify(tx, after, {
                    userId,
                    type: "RESULT_OVERDUE",
                    title: `Quá hạn công bố kết quả: ${ch.title}`,
                    body: `Bài toán "${ch.title}" đã quá hạn công bố kết quả (${dueText}). Quyền đăng bài toán mới sẽ bị khóa cho đến khi hoàn tất công bố.`,
                    link: `/company/challenges/${ch.id}/grading`,
                    dedupeKey,
                    email: true,
                });
                sentForChallenge = true;
                notificationsQueued += 1;
            }

            for (const userId of schoolUserIds) {
                if (alreadySent.has(`${userId}:${dedupeKey}`)) continue;
                await notify(tx, after, {
                    userId,
                    type: "RESULT_OVERDUE",
                    title: `Cảnh báo trễ kết quả bài toán: ${ch.title}`,
                    body: `Bài toán "${ch.title}" đã quá hạn công bố kết quả (${dueText}) và chưa được công bố.`,
                    link: "/school/monitoring?view=overdue",
                    dedupeKey,
                    email: true,
                });
                sentForChallenge = true;
                notificationsQueued += 1;
            }

            if (sentForChallenge) alertedChallenges += 1;
        }
    });

    log.info({ overdueCount: overdue.length, alertedChallenges, notificationsQueued }, "overdue alerts processed");
    return { alertedChallenges, notificationsQueued };
}
