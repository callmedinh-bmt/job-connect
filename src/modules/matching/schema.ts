import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid, vector } from "drizzle-orm/pg-core";
import { FEEDBACK_STATUS, MATCH_KIND } from "../common/enums";
import { pk, ts } from "../common/columns";
import { applications } from "../application/schema";
import { challenges } from "../challenge/schema";
import { users } from "../identity/schema";
import { studentProfiles } from "../student/schema";

export const matchKind = pgEnum("match_kind", MATCH_KIND);
export const feedbackStatus = pgEnum("feedback_status", FEEDBACK_STATUS);

export const profileEmbeddings = pgTable("profile_embeddings", {
    studentId: uuid("student_id").primaryKey().references(() => studentProfiles.id, { onDelete: "cascade" }),
    embedding: vector("embedding", { dimensions: 384 }).notNull(),
    contentHash: text("content_hash").notNull(),
    modelVersion: text("model_version").notNull(),
    ...ts,
}, (t) => [index("profile_embeddings_hnsw").using("hnsw", t.embedding.op("vector_cosine_ops"))]);

export const challengeEmbeddings = pgTable("challenge_embeddings", {
    challengeId: uuid("challenge_id").primaryKey().references(() => challenges.id, { onDelete: "cascade" }),
    embedding: vector("embedding", { dimensions: 384 }).notNull(),
    contentHash: text("content_hash").notNull(),
    modelVersion: text("model_version").notNull(),
    ...ts,
}, (t) => [index("challenge_embeddings_hnsw").using("hnsw", t.embedding.op("vector_cosine_ops"))]);

export interface MatchComponents {
    required: number | null;
    content: number | null;
    preferred: number | null;
    conditions: number | null;
}
export interface MatchExplanation {
    components: { key: keyof MatchComponents; label: string; score: number | null; weight: number }[];
    matchedSkills: string[];
    missingSkills: string[];
    actions: string[];
    missingData: string[];
    potential?: { used: string[]; unused: string[]; previousAvg: number | null; previousCount: number; evidenceRate: number | null };
}

/** kind=LIVE: điểm hiện tại cho (bài toán, sinh viên). kind=SNAPSHOT: điểm chốt lúc ứng tuyển (quy tắc 8). */
export const matchScores = pgTable("match_scores", {
    id: pk(),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    studentId: uuid("student_id").notNull().references(() => studentProfiles.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id").references(() => applications.id, { onDelete: "cascade" }),
    kind: matchKind("kind").notNull().default("LIVE"),
    fitScore: smallint("fit_score").notNull(),
    potentialScore: smallint("potential_score"),
    components: jsonb("components").$type<MatchComponents>().notNull(),
    explanation: jsonb("explanation").$type<MatchExplanation>().notNull(),
    algorithmVersion: integer("algorithm_version").notNull(),
    modelVersion: text("model_version").notNull(),
    inputHash: text("input_hash").notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
    ...ts,
}, (t) => [
    uniqueIndex("match_scores_uq").on(t.challengeId, t.studentId, t.kind),
    index("match_scores_student_idx").on(t.studentId, t.fitScore.desc()),
    index("match_scores_challenge_fit_idx").on(t.challengeId, t.fitScore.desc()),
    check("match_scores_range_chk", sql`${t.fitScore} between 0 and 100 and (${t.potentialScore} is null or ${t.potentialScore} between 0 and 100)`),
]);

export const matchFeedback = pgTable("match_feedback", {
    id: pk(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    studentId: uuid("student_id").notNull().references(() => studentProfiles.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    status: feedbackStatus("status").notNull().default("OPEN"),
    ...ts,
}, (t) => [index("match_feedback_status_idx").on(t.status, t.createdAt)]);

export const algorithmVersions = pgTable("algorithm_versions", {
    id: pk(),
    version: integer("version").notNull().unique(),
    weights: jsonb("weights").$type<Record<string, number>>().notNull(),
    reason: text("reason").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    ...ts,
});
