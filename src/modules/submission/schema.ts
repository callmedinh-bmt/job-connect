import { sql } from "drizzle-orm";
import { check, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { SUBMISSION_FILE_KIND } from "../common/enums";
import { pk, ts } from "../common/columns";
import { applications } from "../application/schema";

export const submissionFileKind = pgEnum("submission_file_kind", SUBMISSION_FILE_KIND);

export const submissions = pgTable("submissions", {
    id: pk(),
    applicationId: uuid("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    repoUrl: text("repo_url"),
    demoUrl: text("demo_url"),
    videoUrl: text("video_url"),
    notes: text("notes").notNull().default(""),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
    ...ts,
}, (t) => [
    uniqueIndex("submissions_app_version_uq").on(t.applicationId, t.version),
    index("submissions_submitted_idx").on(t.submittedAt),
    check("submissions_https_chk", sql`(${t.repoUrl} is null or ${t.repoUrl} like 'https://%') and (${t.demoUrl} is null or ${t.demoUrl} like 'https://%') and (${t.videoUrl} is null or ${t.videoUrl} like 'https://%')`),
]);

export const submissionFiles = pgTable("submission_files", {
    id: pk(),
    submissionId: uuid("submission_id").notNull().references(() => submissions.id, { onDelete: "cascade" }),
    kind: submissionFileKind("kind").notNull().default("REPORT"),
    fileKey: text("file_key").notNull(),
    fileName: text("file_name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    ...ts,
}, (t) => [index("submission_files_submission_idx").on(t.submissionId)]);
