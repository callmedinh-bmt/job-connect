import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, numeric, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { APPEAL_STATUS, ASSIGNMENT_STATUS } from "../common/enums";
import { pk, ts } from "../common/columns";
import { applications } from "../application/schema";
import { challengeCriteria, challenges } from "../challenge/schema";
import { users } from "../identity/schema";

export const assignmentStatus = pgEnum("assignment_status", ASSIGNMENT_STATUS);
export const appealStatus = pgEnum("appeal_status", APPEAL_STATUS);

export const gradingAssignments = pgTable("grading_assignments", {
    id: pk(),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
    graderId: uuid("grader_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    status: assignmentStatus("status").notNull().default("PENDING"),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    ...ts,
}, (t) => [
    uniqueIndex("grading_assignments_uq").on(t.applicationId, t.graderId),
    index("grading_assignments_grader_idx").on(t.graderId, t.status),
    index("grading_assignments_challenge_idx").on(t.challengeId),
]);

export const scores = pgTable("scores", {
    id: pk(),
    applicationId: uuid("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
    criterionId: uuid("criterion_id").notNull().references(() => challengeCriteria.id, { onDelete: "restrict" }),
    graderId: uuid("grader_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    score: numeric("score", { precision: 3, scale: 1 }).notNull(),
    comment: text("comment").notNull().default(""),
    submissionVersion: integer("submission_version").notNull().default(1),
    ...ts,
}, (t) => [
    uniqueIndex("scores_uq").on(t.applicationId, t.criterionId, t.graderId),
    index("scores_application_idx").on(t.applicationId),
    check("scores_range_chk", sql`${t.score} >= 0 and ${t.score} <= 10 and (${t.score} * 2) = trunc(${t.score} * 2)`),
]);

export const results = pgTable("results", {
    id: pk(),
    applicationId: uuid("application_id").notNull().unique().references(() => applications.id, { onDelete: "cascade" }),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    total: numeric("total", { precision: 5, scale: 2 }).notNull(),
    rank: integer("rank"),
    breakdown: jsonb("breakdown").$type<{ criterionId: string; name: string; weight: number; category: string; avg: number }[]>().notNull().default([]),
    gradersCount: smallint("graders_count").notNull().default(1),
    feedback: text("feedback").notNull().default(""),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    ...ts,
}, (t) => [
    index("results_challenge_rank_idx").on(t.challengeId, t.rank),
    check("results_total_chk", sql`${t.total} between 0 and 10`),
]);

export const appeals = pgTable("appeals", {
    id: pk(),
    applicationId: uuid("application_id").notNull().unique().references(() => applications.id, { onDelete: "cascade" }),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    status: appealStatus("status").notNull().default("OPEN"),
    companyReply: text("company_reply"),
    resolution: text("resolution"),
    resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    ...ts,
}, (t) => [index("appeals_status_idx").on(t.status), index("appeals_challenge_idx").on(t.challengeId)]);
