import { sql } from "drizzle-orm";
import { check, index, pgEnum, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { INTERVIEW_STATUS } from "../common/enums";
import { pk, ts } from "../common/columns";
import { applications } from "../application/schema";

export const interviewStatus = pgEnum("interview_status", INTERVIEW_STATUS);

export const interviews = pgTable("interviews", {
    id: pk(),
    applicationId: uuid("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    durationMinutes: smallint("duration_minutes").notNull().default(30),
    location: text("location").notNull().default(""),
    status: interviewStatus("status").notNull().default("PROPOSED"),
    studentNote: text("student_note"),
    ...ts,
}, (t) => [
    index("interviews_application_idx").on(t.applicationId),
    index("interviews_scheduled_idx").on(t.scheduledAt),
    check("interviews_duration_chk", sql`${t.durationMinutes} between 5 and 480`),
]);
