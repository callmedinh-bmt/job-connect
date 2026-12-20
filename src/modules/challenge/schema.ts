import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, numeric, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { CHALLENGE_STATUS, IP_OWNERSHIP, REVIEW_DECISION, SKILL_KIND, WORK_MODES } from "../common/enums";
import { pk, ts } from "../common/columns";
import { users } from "../identity/schema";
import { companies, skills } from "../org/schema";

export const challengeStatus = pgEnum("challenge_status", CHALLENGE_STATUS);
export const workMode = pgEnum("work_mode", WORK_MODES);
export const ipOwnership = pgEnum("ip_ownership", IP_OWNERSHIP);
export const skillKind = pgEnum("skill_kind", SKILL_KIND);
export const reviewDecision = pgEnum("review_decision", REVIEW_DECISION);

export const challenges = pgTable("challenges", {
    id: pk(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "restrict" }),
    createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    status: challengeStatus("status").notNull().default("DRAFT"),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    field: text("field").notNull().default("Công nghệ thông tin"),
    position: text("position").notNull().default(""),
    workMode: workMode("work_mode").notNull().default("HYBRID"),
    location: text("location").notNull().default(""),
    context: text("context").notNull().default(""),
    problem: text("problem").notNull().default(""),
    requirements: text("requirements").notNull().default(""),
    deliverables: text("deliverables").notNull().default(""),
    benefitType: text("benefit_type").notNull().default("Trợ cấp"),
    benefitMin: integer("benefit_min"),
    benefitMax: integer("benefit_max"),
    benefitsText: text("benefits_text").notNull().default(""),
    ipOwnership: ipOwnership("ip_ownership").notNull().default("STUDENT"),
    ipTermsText: text("ip_terms_text").notNull().default(""),
    ipTermsVersion: integer("ip_terms_version").notNull().default(1),
    estimatedHours: smallint("estimated_hours").notNull().default(8),
    candidateSlots: smallint("candidate_slots").notNull().default(10),
    positions: smallint("positions").notNull().default(1),
    opensAt: timestamp("opens_at", { withTimezone: true }),
    applyDeadline: timestamp("apply_deadline", { withTimezone: true }),
    workStartsAt: timestamp("work_starts_at", { withTimezone: true }),
    submitDeadline: timestamp("submit_deadline", { withTimezone: true }),
    resultsDueAt: timestamp("results_due_at", { withTimezone: true }),
    resultsPublishedAt: timestamp("results_published_at", { withTimezone: true }),
    gpaFilterEnabled: boolean("gpa_filter_enabled").notNull().default(false),
    minGpa: numeric("min_gpa", { precision: 3, scale: 2 }),
    targetYears: smallint("target_years").array().notNull().default(sql`'{}'::smallint[]`),
    targetMajorIds: uuid("target_major_ids").array().notNull().default(sql`'{}'::uuid[]`),
    hoursPerWeek: smallint("hours_per_week"),
    cancelReason: text("cancel_reason"),
    criteriaLockedAt: timestamp("criteria_locked_at", { withTimezone: true }),
    contentHash: text("content_hash"),
    version: integer("version").notNull().default(1),
    ...ts,
}, (t) => [
    index("challenges_company_idx").on(t.companyId),
    index("challenges_status_idx").on(t.status),
    index("challenges_status_deadline_idx").on(t.status, t.applyDeadline),
    index("challenges_submit_deadline_idx").on(t.submitDeadline),
    index("challenges_results_due_idx").on(t.resultsDueAt),
    index("challenges_field_idx").on(t.field),
    index("challenges_created_idx").on(t.createdAt.desc()),
    check("challenges_hours_chk", sql`${t.estimatedHours} between 1 and 400`),
    check("challenges_slots_chk", sql`${t.candidateSlots} >= 1 and ${t.positions} >= 1 and ${t.positions} <= ${t.candidateSlots}`),
    check("challenges_benefit_chk", sql`${t.benefitMin} is null or ${t.benefitMax} is null or ${t.benefitMin} <= ${t.benefitMax}`),
    check("challenges_cancel_chk", sql`${t.status} <> 'CANCELLED' or ${t.cancelReason} is not null`),
    check("challenges_min_gpa_chk", sql`${t.minGpa} is null or (${t.minGpa} between 0 and 4)`),
]);

export const challengeSkills = pgTable("challenge_skills", {
    id: pk(),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id").notNull().references(() => skills.id, { onDelete: "restrict" }),
    kind: skillKind("kind").notNull().default("REQUIRED"),
    level: smallint("level").notNull().default(3),
    ...ts,
}, (t) => [
    uniqueIndex("challenge_skills_uq").on(t.challengeId, t.skillId),
    index("challenge_skills_skill_idx").on(t.skillId),
    check("challenge_skills_level_chk", sql`${t.level} between 1 and 5`),
]);

export const challengeCriteria = pgTable("challenge_criteria", {
    id: pk(),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    category: text("category").notNull().default("Chung"),
    weight: smallint("weight").notNull(),
    ...ts,
}, (t) => [
    uniqueIndex("challenge_criteria_pos_uq").on(t.challengeId, t.position),
    check("challenge_criteria_weight_chk", sql`${t.weight} between 1 and 100`),
]);

export const challengeAttachments = pgTable("challenge_attachments", {
    id: pk(),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    fileKey: text("file_key").notNull(),
    fileName: text("file_name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    ...ts,
}, (t) => [index("challenge_attachments_challenge_idx").on(t.challengeId)]);

export const challengeReviews = pgTable("challenge_reviews", {
    id: pk(),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    reviewerId: uuid("reviewer_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    decision: reviewDecision("decision").notNull(),
    reason: text("reason").notNull(),
    checklist: jsonb("checklist").$type<Record<string, boolean>>().notNull().default({}),
    sectionComments: jsonb("section_comments").$type<Record<string, string>>().notNull().default({}),
    version: integer("version").notNull().default(1),
    ...ts,
}, (t) => [index("challenge_reviews_challenge_idx").on(t.challengeId), check("challenge_reviews_reason_chk", sql`length(trim(${t.reason})) > 0`)]);

export const challengeSnapshots = pgTable("challenge_snapshots", {
    id: pk(),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    ...ts,
}, (t) => [uniqueIndex("challenge_snapshots_uq").on(t.challengeId, t.version)]);

export const challengeQuestions = pgTable("challenge_questions", {
    id: pk(),
    challengeId: uuid("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
    askerId: uuid("asker_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    question: text("question").notNull(),
    answer: text("answer"),
    answeredBy: uuid("answered_by").references(() => users.id, { onDelete: "set null" }),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    ...ts,
}, (t) => [index("challenge_questions_challenge_idx").on(t.challengeId, t.createdAt)]);

