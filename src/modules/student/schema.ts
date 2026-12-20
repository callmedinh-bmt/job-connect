import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, numeric, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { PROJECT_KIND } from "../common/enums";
import { pk, ts } from "../common/columns";
import { users } from "../identity/schema";
import { faculties, majors, schools, skills } from "../org/schema";

export const projectKind = pgEnum("project_kind", PROJECT_KIND);

export const studentProfiles = pgTable("student_profiles", {
    id: pk(),
    userId: uuid("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
    schoolId: uuid("school_id").references(() => schools.id, { onDelete: "set null" }),
    facultyId: uuid("faculty_id").references(() => faculties.id, { onDelete: "set null" }),
    majorId: uuid("major_id").references(() => majors.id, { onDelete: "set null" }),
    studentCode: text("student_code").unique(),
    yearOfStudy: smallint("year_of_study"),
    gpa: numeric("gpa", { precision: 3, scale: 2 }),
    phone: text("phone"),
    headline: text("headline").notNull().default(""),
    bio: text("bio").notNull().default(""),
    goal: text("goal").notNull().default(""),
    hoursPerWeek: smallint("hours_per_week"),
    preferredLocation: text("preferred_location"),
    openToRemote: boolean("open_to_remote").notNull().default(true),
    githubUrl: text("github_url"),
    linkedinUrl: text("linkedin_url"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    verifiedBy: uuid("verified_by").references(() => users.id, { onDelete: "set null" }),
    shareResultsEnabled: boolean("share_results_enabled").notNull().default(false),
    aiScoreVisible: boolean("ai_score_visible").notNull().default(true),
    completeness: smallint("completeness").notNull().default(0),
    contentHash: text("content_hash"),
    ...ts,
}, (t) => [
    index("student_profiles_faculty_idx").on(t.facultyId),
    index("student_profiles_major_idx").on(t.majorId),
    index("student_profiles_verified_idx").on(t.verifiedAt),
    check("student_profiles_gpa_chk", sql`${t.gpa} is null or (${t.gpa} >= 0 and ${t.gpa} <= 4)`),
    check("student_profiles_year_chk", sql`${t.yearOfStudy} is null or (${t.yearOfStudy} between 1 and 8)`),
    check("student_profiles_hours_chk", sql`${t.hoursPerWeek} is null or (${t.hoursPerWeek} between 0 and 80)`),
    check("student_profiles_completeness_chk", sql`${t.completeness} between 0 and 100`),
]);

export const studentSkills = pgTable("student_skills", {
    id: pk(),
    studentId: uuid("student_id").notNull().references(() => studentProfiles.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id").notNull().references(() => skills.id, { onDelete: "cascade" }),
    level: smallint("level").notNull().default(3),
    evidenceUrl: text("evidence_url"),
    ...ts,
}, (t) => [
    uniqueIndex("student_skills_uq").on(t.studentId, t.skillId),
    index("student_skills_skill_idx").on(t.skillId),
    check("student_skills_level_chk", sql`${t.level} between 1 and 5`),
]);

export const studentProjects = pgTable("student_projects", {
    id: pk(),
    studentId: uuid("student_id").notNull().references(() => studentProfiles.id, { onDelete: "cascade" }),
    kind: projectKind("kind").notNull().default("PROJECT"),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    url: text("url"),
    issuer: text("issuer"),
    skillIds: uuid("skill_ids").array().notNull().default(sql`'{}'::uuid[]`),
    startedAt: date("started_at"),
    endedAt: date("ended_at"),
    ...ts,
}, (t) => [index("student_projects_student_idx").on(t.studentId), index("student_projects_kind_idx").on(t.kind)]);

export const studentCvs = pgTable("student_cvs", {
    id: pk(),
    studentId: uuid("student_id").notNull().references(() => studentProfiles.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    fileKey: text("file_key").notNull(),
    fileName: text("file_name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    ...ts,
}, (t) => [index("student_cvs_student_idx").on(t.studentId), check("student_cvs_size_chk", sql`${t.size} > 0`)]);
