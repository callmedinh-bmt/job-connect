import { index, jsonb, pgEnum, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { EXPORT_STATUS, REPORT_STATUS } from "../common/enums";
import { pk, ts } from "../common/columns";
import { challenges } from "../challenge/schema";
import { users } from "../identity/schema";

export const reportStatus = pgEnum("report_status", REPORT_STATUS);
export const exportStatus = pgEnum("export_status", EXPORT_STATUS);

export const violationReports = pgTable("violation_reports", {
    id: pk(),
    reporterId: uuid("reporter_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    status: reportStatus("status").notNull().default("OPEN"),
    resolution: text("resolution"),
    ...ts,
}, (t) => [index("violation_reports_status_idx").on(t.status, t.createdAt)]);

export const exportJobs = pgTable("export_jobs", {
    id: pk(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    params: jsonb("params").$type<Record<string, unknown>>().notNull().default({}),
    status: exportStatus("status").notNull().default("PENDING"),
    fileKey: text("file_key"),
    error: text("error"),
    ...ts,
}, (t) => [index("export_jobs_user_idx").on(t.userId, t.createdAt.desc())]);
