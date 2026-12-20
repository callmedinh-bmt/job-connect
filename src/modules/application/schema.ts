import { sql } from "drizzle-orm";
import { boolean, check, index, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { APPLICATION_STATUS, CONSENT_TYPE } from "../common/enums";
import { pk, ts } from "../common/columns";
import { challenges } from "../challenge/schema";
import { users } from "../identity/schema";
import { studentCvs, studentProfiles } from "../student/schema";

export const applicationStatus = pgEnum("application_status", APPLICATION_STATUS);
export const consentType = pgEnum("consent_type", CONSENT_TYPE);

export const applications = pgTable("applications", {
    id: pk(),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    studentId: uuid("student_id").notNull().references(() => studentProfiles.id, { onDelete: "cascade" }),
    status: applicationStatus("status").notNull().default("APPLIED"),
    motivation: text("motivation").notNull().default(""),
    cvId: uuid("cv_id").references(() => studentCvs.id, { onDelete: "set null" }),
    /** Bản sao hồ sơ phía doanh nghiệp; bị xóa khi hết hạn lưu (quy tắc 16). */
    profileSnapshot: jsonb("profile_snapshot").$type<Record<string, unknown>>(),
    cvCopyKey: text("cv_copy_key"),
    cvCopyName: text("cv_copy_name"),
    retainConsent: boolean("retain_consent").notNull().default(false),
    appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
    shortlistedAt: timestamp("shortlisted_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    statusReason: text("status_reason"),
    retentionExpiresAt: timestamp("retention_expires_at", { withTimezone: true }),
    purgedAt: timestamp("purged_at", { withTimezone: true }),
    ...ts,
}, (t) => [
    uniqueIndex("applications_challenge_student_uq").on(t.challengeId, t.studentId),
    index("applications_student_idx").on(t.studentId),
    index("applications_challenge_status_idx").on(t.challengeId, t.status),
    index("applications_status_idx").on(t.status),
    index("applications_applied_idx").on(t.challengeId, t.appliedAt.desc()),
    index("applications_retention_idx").on(t.retentionExpiresAt),
    check("applications_reject_reason_chk", sql`${t.status} <> 'REJECTED' or ${t.statusReason} is not null`),
]);

export const applicationStatusHistory = pgTable("application_status_history", {
    id: pk(),
    applicationId: uuid("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
    fromStatus: applicationStatus("from_status"),
    toStatus: applicationStatus("to_status").notNull(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    reason: text("reason"),
    ...ts,
}, (t) => [index("application_status_history_app_idx").on(t.applicationId, t.createdAt)]);

export const consents = pgTable("consents", {
    id: pk(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id").references(() => applications.id, { onDelete: "cascade" }),
    type: consentType("type").notNull(),
    granted: boolean("granted").notNull(),
    termsVersion: text("terms_version").notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
    ...ts,
}, (t) => [index("consents_user_idx").on(t.userId, t.type), index("consents_application_idx").on(t.applicationId)]);

export const bookmarks = pgTable("bookmarks", {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    ...ts,
}, (t) => [primaryKey({ columns: [t.userId, t.challengeId] }), index("bookmarks_challenge_idx").on(t.challengeId)]);

