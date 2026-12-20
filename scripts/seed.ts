import { hashPassword } from "better-auth/crypto";
import { eq, inArray } from "drizzle-orm";
import { db, pool, schema, type Tx } from "@/lib/db";
import { env } from "@/lib/env";
import { moduleLogger } from "@/lib/logger";
import { buildWorld } from "./seed/challenges";
import { SCHOOL } from "./seed/data";
import { buildExtras } from "./seed/extras";
import { DEMO, buildPeople, type ExistingOrg } from "./seed/people";
import { HOUR, detId, insertAll } from "./seed/util";

const log = moduleLogger("seed");

/** Mật khẩu chung của dữ liệu mẫu; chỉ tồn tại ở môi trường phát triển (seed bị chặn khi NODE_ENV=production). */
const DEMO_PASSWORD = "Demo@12345";
const ANCHOR_KEY = "seed.anchor";

/**
 * Mốc "bây giờ" của seed được lưu lần đầu vào system_settings. Lần chạy lại dùng đúng mốc đó nên sinh ra
 * cùng khóa và cùng dữ liệu; các bản ghi đã có bị bỏ qua (onConflictDoNothing) thay vì nhân đôi.
 */
async function resolveAnchor(): Promise<{ now: Date; fresh: boolean }> {
    const [row] = await db.select().from(schema.systemSettings).where(eq(schema.systemSettings.key, ANCHOR_KEY)).limit(1);
    if (row && typeof row.value === "string") return { now: new Date(row.value), fresh: false };
    const now = new Date(Math.floor(Date.now() / HOUR) * HOUR);
    return { now, fresh: true };
}

/** Nếu trường PTIT và danh mục đã có (tạo bằng cách khác), dùng lại khóa của chúng để khóa ngoại luôn hợp lệ. */
async function loadExistingOrg(): Promise<ExistingOrg> {
    const existing: ExistingOrg = { schoolId: null, faculties: new Map(), majors: new Map(), skills: new Map() };
    const [school] = await db.select({ id: schema.schools.id }).from(schema.schools).where(eq(schema.schools.code, SCHOOL.code)).limit(1);
    if (school) {
        existing.schoolId = school.id;
        const faculties = await db.select().from(schema.faculties).where(eq(schema.faculties.schoolId, school.id));
        for (const f of faculties) existing.faculties.set(f.code, f.id);
        const facultyCodeById = new Map(faculties.map((f) => [f.id, f.code]));
        if (faculties.length) {
            const majors = await db.select().from(schema.majors).where(inArray(schema.majors.facultyId, faculties.map((f) => f.id)));
            for (const m of majors) existing.majors.set(facultyCodeById.get(m.facultyId)! + ":" + m.code, m.id);
        }
    }
    for (const s of await db.select({ id: schema.skills.id, slug: schema.skills.slug }).from(schema.skills)) existing.skills.set(s.slug, s.id);
    return existing;
}

async function insertAndLog(tx: Tx, name: string, table: Parameters<typeof insertAll>[1], rows: Parameters<typeof insertAll>[2]) {
    const n = await insertAll(tx, table, rows);
    log.info({ table: name, rows: n }, "seeded table");
}

async function main() {
    if (env.NODE_ENV === "production") {
        throw new Error("Từ chối chạy seed khi NODE_ENV=production.");
    }
    const startedAt = Date.now();
    const { now, fresh } = await resolveAnchor();
    log.info({ anchor: now.toISOString(), firstRun: fresh }, "seed started");

    const passwordHash = await hashPassword(DEMO_PASSWORD);
    const people = buildPeople(now, await loadExistingOrg());
    const world = buildWorld(now, people, env.RETENTION_DAYS);
    const extras = buildExtras(now, people, world);
    const r = world.rows;

    await db.transaction(async (tx) => {
        await tx.insert(schema.systemSettings).values({ key: ANCHOR_KEY, value: now.toISOString() }).onConflictDoNothing();
        const ins = (name: string, table: Parameters<typeof insertAll>[1], rows: Parameters<typeof insertAll>[2]) => insertAndLog(tx, name, table, rows);

        await ins("schools", schema.schools, people.rows.schools);
        await ins("faculties", schema.faculties, people.rows.faculties);
        await ins("majors", schema.majors, people.rows.majors);
        await ins("skills", schema.skills, people.rows.skills);
        await ins("users", schema.users, people.rows.users);
        await ins("accounts", schema.accounts, people.rows.users.map((u) => ({
            id: detId("account:" + u.id, u.createdAt as Date), accountId: u.id!, providerId: "credential", userId: u.id!, password: passwordHash,
            createdAt: u.createdAt as Date, updatedAt: u.createdAt as Date,
        })));
        await ins("companies", schema.companies, people.rows.companies);
        await ins("company_members", schema.companyMembers, people.rows.members);
        await ins("company_verifications", schema.companyVerifications, people.rows.verifications);
        await ins("student_profiles", schema.studentProfiles, people.rows.profiles);
        await ins("student_skills", schema.studentSkills, people.rows.studentSkills);
        await ins("student_projects", schema.studentProjects, people.rows.projects);

        // Tiêu chí bị trigger khóa sau khi duyệt: chèn bài toán chưa khóa, chèn tiêu chí (chỉ phần còn thiếu), rồi mới khóa.
        await ins("challenges", schema.challenges, r.challenges.map((c) => ({ ...c, criteriaLockedAt: null })));
        await ins("challenge_skills", schema.challengeSkills, r.challengeSkills);
        const have = await tx.select({ challengeId: schema.challengeCriteria.challengeId }).from(schema.challengeCriteria).where(inArray(schema.challengeCriteria.challengeId, r.challenges.map((c) => c.id!)));
        const hasCriteria = new Set(have.map((h) => h.challengeId));
        await ins("challenge_criteria", schema.challengeCriteria, r.criteria.filter((c) => !hasCriteria.has(c.challengeId)));
        for (const c of r.challenges) {
            if (!c.criteriaLockedAt) continue;
            await tx.update(schema.challenges).set({ criteriaLockedAt: c.criteriaLockedAt }).where(eq(schema.challenges.id, c.id!));
        }
        await ins("challenge_reviews", schema.challengeReviews, r.reviews);
        await ins("challenge_snapshots", schema.challengeSnapshots, r.snapshots);
        await ins("challenge_questions", schema.challengeQuestions, r.questions);
        await ins("applications", schema.applications, r.applications);
        await ins("application_status_history", schema.applicationStatusHistory, r.history);
        await ins("consents", schema.consents, [...r.consents, ...extras.consents]);
        await ins("submissions", schema.submissions, r.submissions);
        await ins("grading_assignments", schema.gradingAssignments, r.assignments);
        await ins("scores", schema.scores, r.scores);
        await ins("results", schema.results, r.results);
        await ins("appeals", schema.appeals, r.appeals);
        await ins("interviews", schema.interviews, r.interviews);
        await ins("algorithm_versions", schema.algorithmVersions, extras.algorithmVersions);
        await ins("match_scores", schema.matchScores, extras.matchScores);
        await ins("bookmarks", schema.bookmarks, extras.bookmarks);
        await ins("violation_reports", schema.violationReports, extras.violations);
        await ins("match_feedback", schema.matchFeedback, extras.feedback);
        await ins("notification_preferences", schema.notificationPreferences, extras.preferences);
        await ins("notifications", schema.notifications, extras.notifications);
        await ins("audit_logs", schema.auditLogs, extras.auditLogs);
    });

    log.info({ elapsedMs: Date.now() - startedAt }, "seed finished");
    process.stdout.write(
        [
            "",
            "Tài khoản demo (mật khẩu chung: " + DEMO_PASSWORD + ")",
            "  Sinh viên : " + DEMO.student,
            "  Doanh nghiệp: " + DEMO.company + " (OWNER của " + people.companies[0]!.name + ")",
            "  Nhà trường: " + DEMO.school,
            "",
        ].join("\n"),
    );
}

main()
    .catch((err: unknown) => {
        log.error({ err: err instanceof Error ? { message: err.message, stack: err.stack } : String(err) }, "seed failed");
        process.exitCode = 1;
    })
    .finally(async () => {
        await pool.end().catch(() => undefined);
    });

