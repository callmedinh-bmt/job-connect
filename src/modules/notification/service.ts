import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { AppError } from "@/modules/common/errors";

export interface NotificationItem {
    id: string; type: string; title: string; body: string; link: string | null; readAt: Date | null; createdAt: Date;
}

export async function unreadCount(userId: string): Promise<number> {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.notifications)
        .where(and(eq(schema.notifications.userId, userId), isNull(schema.notifications.readAt)));
    return r?.n ?? 0;
}

/** Phân trang theo con trỏ (createdAt giảm dần). cursor là ISO của createdAt bản ghi cuối trang trước. */
export async function listNotifications(userId: string, opts: { cursor?: string; limit?: number; unreadOnly?: boolean } = {}) {
    const limit = Math.min(opts.limit ?? 20, 100);
    const where = and(
        eq(schema.notifications.userId, userId),
        opts.unreadOnly ? isNull(schema.notifications.readAt) : undefined,
        opts.cursor ? lt(schema.notifications.createdAt, new Date(opts.cursor)) : undefined,
    );
    const rows = await db.select({
        id: schema.notifications.id, type: schema.notifications.type, title: schema.notifications.title, body: schema.notifications.body,
        link: schema.notifications.link, readAt: schema.notifications.readAt, createdAt: schema.notifications.createdAt,
    }).from(schema.notifications).where(where).orderBy(desc(schema.notifications.createdAt)).limit(limit + 1);
    const items = rows.slice(0, limit);
    return { items, nextCursor: rows.length > limit ? items[items.length - 1]!.createdAt.toISOString() : null };
}

export async function markRead(userId: string, id: string): Promise<void> {
    const res = await db.update(schema.notifications).set({ readAt: new Date() })
        .where(and(eq(schema.notifications.id, id), eq(schema.notifications.userId, userId))).returning({ id: schema.notifications.id });
    if (!res.length) throw new AppError("NOT_FOUND", "Không tìm thấy thông báo");
}

export async function markAllRead(userId: string): Promise<number> {
    const res = await db.update(schema.notifications).set({ readAt: new Date() })
        .where(and(eq(schema.notifications.userId, userId), isNull(schema.notifications.readAt))).returning({ id: schema.notifications.id });
    return res.length;
}

export async function getPreferences(userId: string) {
    return db.select().from(schema.notificationPreferences).where(eq(schema.notificationPreferences.userId, userId));
}

export async function setPreference(userId: string, type: (typeof schema.notificationType.enumValues)[number], pref: { email: boolean; inApp: boolean }) {
    await db.insert(schema.notificationPreferences).values({ userId, type, ...pref })
        .onConflictDoUpdate({ target: [schema.notificationPreferences.userId, schema.notificationPreferences.type], set: { ...pref, updatedAt: new Date() } });
}
