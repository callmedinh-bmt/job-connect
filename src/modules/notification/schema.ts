import { boolean, index, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { NOTIFICATION_TYPE } from "../common/enums";
import { pk, ts } from "../common/columns";
import { users } from "../identity/schema";

export const notificationType = pgEnum("notification_type", NOTIFICATION_TYPE);

export const notifications = pgTable("notifications", {
    id: pk(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    type: notificationType("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    link: text("link"),
    /** Khóa chống gửi trùng (ví dụ nhắc hạn 24h cho cùng một đơn). */
    dedupeKey: text("dedupe_key"),
    readAt: timestamp("read_at", { withTimezone: true }),
    ...ts,
}, (t) => [
    index("notifications_user_idx").on(t.userId, t.readAt, t.createdAt.desc()),
    uniqueIndex("notifications_dedupe_uq").on(t.userId, t.dedupeKey),
]);

export const notificationPreferences = pgTable("notification_preferences", {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    type: notificationType("type").notNull(),
    email: boolean("email").notNull().default(true),
    inApp: boolean("in_app").notNull().default(true),
    ...ts,
}, (t) => [primaryKey({ columns: [t.userId, t.type] })]);
