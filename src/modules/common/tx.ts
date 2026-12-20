import { and, eq, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { db, schema, type Tx } from "@/lib/db";
import { newId } from "@/lib/ids";
import { enqueue } from "@/lib/queue";
import { renderMail } from "@/lib/mailer";
import { moduleLogger } from "@/lib/logger";
import { cacheDelPrefix } from "@/lib/redis";
import type { NotificationType } from "./enums";

const log = moduleLogger("tx");

/** Việc chạy SAU khi transaction commit (gửi email, xóa cache, đưa job). Không bao giờ chạy bên trong transaction. */
export type AfterCommit = Array<() => Promise<unknown>>;

/**
 * Chạy một transaction ngắn. Hàm trả về danh sách afterCommit được chạy sau khi commit thành công;
 * lỗi ở afterCommit chỉ ghi log, không làm hỏng nghiệp vụ đã commit.
 */
export async function withTx<T>(fn: (tx: Tx, after: AfterCommit) => Promise<T>): Promise<T> {
    const after: AfterCommit = [];
    const result = await db.transaction(async (tx) => fn(tx, after), { isolationLevel: "read committed" });
    for (const job of after) {
        try { await job(); } catch (e) { log.error({ err: (e as Error).message }, "afterCommit failed"); }
    }
    return result;
}

/** SELECT ... FOR UPDATE một dòng theo id; trả về dòng đã khóa hoặc undefined. */
export async function lockById<T extends PgTable & { id: unknown }>(tx: Tx, table: T, id: string): Promise<T["$inferSelect"] | undefined> {
    const rows = await tx.select().from(table as PgTable).where(eq((table as unknown as { id: never }).id, id as never)).for("update").limit(1);
    return rows[0] as T["$inferSelect"] | undefined;
}

export interface AuditInput {
    actorId: string | null;
    action: string;
    entityType: string;
    entityId: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    requestId?: string;
}

export async function audit(tx: Tx, a: AuditInput): Promise<void> {
    await tx.insert(schema.auditLogs).values({
        id: newId(), actorId: a.actorId, action: a.action, entityType: a.entityType, entityId: a.entityId,
        before: a.before ?? null, after: a.after ?? null, requestId: a.requestId ?? null,
    });
}

export interface NotifyInput {
    userId: string;
    type: NotificationType;
    title: string;
    body?: string;
    link?: string;
    dedupeKey?: string;
    email?: boolean;
}

/**
 * Tạo thông báo trong transaction (trùng dedupeKey thì bỏ qua). Email được xếp vào afterCommit
 * và chỉ gửi khi người dùng không tắt kênh email cho loại thông báo này.
 */
export async function notify(tx: Tx, after: AfterCommit, n: NotifyInput): Promise<void> {
    const inserted = await tx.insert(schema.notifications).values({
        id: newId(), userId: n.userId, type: n.type, title: n.title, body: n.body ?? "", link: n.link ?? null, dedupeKey: n.dedupeKey ?? null,
    }).onConflictDoNothing().returning({ id: schema.notifications.id });
    if (!inserted.length || n.email === false) return;
    const [pref] = await tx.select().from(schema.notificationPreferences)
        .where(and(eq(schema.notificationPreferences.userId, n.userId), eq(schema.notificationPreferences.type, n.type))).limit(1);
    if (pref && !pref.email) return;
    const [u] = await tx.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, n.userId)).limit(1);
    if (!u) return;
    const base = process.env.APP_URL ?? "";
    const { html, text } = renderMail({ title: n.title, body: n.body ?? "", actionUrl: n.link ? `${base}${n.link}` : undefined, actionLabel: "Xem chi tiết" });
    after.push(() => enqueue("mail.send", { to: u.email, subject: n.title, html, text }));
}

/** Xóa cache công khai khi dữ liệu đổi. */
export const invalidatePublicCache = (): Promise<void> => cacheDelPrefix("pub:");

/** Ghi lịch sử đổi trạng thái đơn. */
export async function recordApplicationStatus(
    tx: Tx, applicationId: string, from: string | null, to: string, actorId: string | null, reason?: string | null,
): Promise<void> {
    await tx.insert(schema.applicationStatusHistory).values({
        id: newId(), applicationId, fromStatus: from as never, toStatus: to as never, actorId, reason: reason ?? null,
    });
}

export { sql };
export type { SQL };
