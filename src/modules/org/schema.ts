import { sql } from "drizzle-orm";
import { check, index, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { COMPANY_STATUS, MEMBER_ROLES } from "../common/enums";
import { pk, ts } from "../common/columns";
import { users } from "../identity/schema";

export const companyStatus = pgEnum("company_status", COMPANY_STATUS);
export const memberRole = pgEnum("member_role", MEMBER_ROLES);

export const schools = pgTable("schools", {
    id: pk(),
    name: text("name").notNull(),
    code: text("code").notNull().unique(),
    ...ts,
});

export const faculties = pgTable("faculties", {
    id: pk(),
    schoolId: uuid("school_id").notNull().references(() => schools.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    code: text("code").notNull(),
    ...ts,
}, (t) => [uniqueIndex("faculties_school_code_uq").on(t.schoolId, t.code)]);

export const majors = pgTable("majors", {
    id: pk(),
    facultyId: uuid("faculty_id").notNull().references(() => faculties.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    code: text("code").notNull(),
    ...ts,
}, (t) => [uniqueIndex("majors_faculty_code_uq").on(t.facultyId, t.code), index("majors_faculty_idx").on(t.facultyId)]);

export const skills = pgTable("skills", {
    id: pk(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    category: text("category").notNull().default("Khác"),
    ...ts,
}, (t) => [index("skills_category_idx").on(t.category)]);

export const companies = pgTable("companies", {
    id: pk(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    taxCode: text("tax_code"),
    description: text("description").notNull().default(""),
    industry: text("industry").notNull().default("Công nghệ thông tin"),
    size: text("size").notNull().default("11-50"),
    address: text("address").notNull().default(""),
    website: text("website"),
    logoUrl: text("logo_url"),
    representative: text("representative"),
    status: companyStatus("status").notNull().default("PENDING"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    ...ts,
}, (t) => [index("companies_status_idx").on(t.status), index("companies_industry_idx").on(t.industry)]);

export const companyMembers = pgTable("company_members", {
    id: pk(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull().default("RECRUITER"),
    ...ts,
}, (t) => [uniqueIndex("company_members_uq").on(t.companyId, t.userId), index("company_members_user_idx").on(t.userId)]);

export const companyVerifications = pgTable("company_verifications", {
    id: pk(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    status: companyStatus("status").notNull().default("PENDING"),
    licenseFileKey: text("license_file_key"),
    licenseFileName: text("license_file_name"),
    note: text("note"),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    details: jsonb("details").$type<Record<string, unknown>>().default({}),
    ...ts,
}, (t) => [index("company_verifications_company_idx").on(t.companyId), index("company_verifications_status_idx").on(t.status),
    check("company_verifications_reviewed_chk", sql`${t.reviewedAt} is null or ${t.reviewedBy} is not null`)]);
