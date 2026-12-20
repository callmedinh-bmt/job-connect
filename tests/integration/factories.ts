import { db, schema } from "@/lib/db";
import { newId } from "@/lib/ids";
import type { Actor } from "@/lib/session";
import type { ChallengeStatus, MemberRole } from "@/modules/common/enums";

let seq = 0;
const n = () => ++seq;

export async function makeSchool() {
    const [school] = await db.insert(schema.schools).values({ name: "Học viện Test", code: `T${n()}` }).returning();
    const [faculty] = await db.insert(schema.faculties).values({ schoolId: school!.id, name: "Khoa CNTT", code: `CNTT${n()}` }).returning();
    const [major] = await db.insert(schema.majors).values({ facultyId: faculty!.id, name: "Kỹ thuật phần mềm", code: `KTPM${n()}` }).returning();
    return { school: school!, faculty: faculty!, major: major! };
}

export async function makeSkills(names: string[] = ["React", "TypeScript", "PostgreSQL", "Docker"]) {
    return db.insert(schema.skills).values(names.map((name) => ({ name, slug: `${name.toLowerCase()}-${n()}`, category: "Công nghệ" }))).returning();
}

async function makeUser(role: "STUDENT" | "COMPANY" | "SCHOOL", name?: string) {
    const i = n();
    const [u] = await db.insert(schema.users).values({
        id: newId(), name: name ?? `${role} ${i}`, email: `${role.toLowerCase()}${i}@test.local`, emailVerified: true, role,
    }).returning();
    return u!;
}

export interface TestSchoolStaff { actor: Actor }
export async function makeSchoolStaff(): Promise<Actor> {
    const u = await makeUser("SCHOOL");
    return { id: u.id, name: u.name, email: u.email, role: "SCHOOL", memberships: [], studentId: null };
}

export interface TestCompany { companyId: string; owner: Actor; recruiter: Actor; reviewer: Actor; reviewer2: Actor }
/** Công ty đã (hoặc chưa) xác minh cùng 4 thành viên: OWNER, RECRUITER, 2 REVIEWER. */
export async function makeCompany(opts: { verified?: boolean } = {}): Promise<TestCompany> {
    const verified = opts.verified ?? true;
    const [c] = await db.insert(schema.companies).values({
        name: `Công ty ${n()}`, slug: `cong-ty-${n()}`, status: verified ? "VERIFIED" : "PENDING", verifiedAt: verified ? new Date() : null,
    }).returning();
    const mk = async (role: MemberRole): Promise<Actor> => {
        const u = await makeUser("COMPANY");
        await db.insert(schema.companyMembers).values({ companyId: c!.id, userId: u.id, role });
        return { id: u.id, name: u.name, email: u.email, role: "COMPANY", memberships: [{ companyId: c!.id, role }], studentId: null };
    };
    return { companyId: c!.id, owner: await mk("OWNER"), recruiter: await mk("RECRUITER"), reviewer: await mk("REVIEWER"), reviewer2: await mk("REVIEWER") };
}

export interface MakeStudentOpts {
    verified?: boolean; completeness?: number; gpa?: string | null; skillIds?: string[]; majorId?: string; facultyId?: string; yearOfStudy?: number;
}
export async function makeStudent(opts: MakeStudentOpts = {}): Promise<Actor> {
    const u = await makeUser("STUDENT");
    const [p] = await db.insert(schema.studentProfiles).values({
        userId: u.id, studentCode: `B21DCCN${n()}`, completeness: opts.completeness ?? 90, gpa: opts.gpa === undefined ? "3.20" : opts.gpa,
        yearOfStudy: opts.yearOfStudy ?? 3, majorId: opts.majorId, facultyId: opts.facultyId, verifiedAt: opts.verified === false ? null : new Date(),
        headline: "Sinh viên", bio: "Giới thiệu", goal: "Trở thành kỹ sư",
    }).returning();
    if (opts.skillIds?.length) {
        await db.insert(schema.studentSkills).values(opts.skillIds.map((skillId) => ({ studentId: p!.id, skillId, level: 4 })));
    }
    return { id: u.id, name: u.name, email: u.email, role: "STUDENT", memberships: [], studentId: p!.id };
}

export interface MakeChallengeOpts {
    companyId: string; createdBy: string; status?: ChallengeStatus; slots?: number; positions?: number; skillIds?: string[];
    opensAt?: Date | null; applyDeadline?: Date | null; workStartsAt?: Date | null; submitDeadline?: Date | null; locked?: boolean; resultsDueAt?: Date | null;
    criteria?: { name: string; weight: number; category?: string }[]; estimatedHours?: number; gpaFilter?: number | null;
}
const HOUR = 3_600_000;
export async function makeChallenge(o: MakeChallengeOpts) {
    const now = Date.now();
    const status = o.status ?? "DRAFT";
    const [ch] = await db.insert(schema.challenges).values({
        companyId: o.companyId, createdBy: o.createdBy, status, title: `Bài toán thực tế số ${n()}`, summary: "Tóm tắt", field: "Công nghệ thông tin",
        problem: "Mô tả vấn đề", deliverables: "Mã nguồn và báo cáo", requirements: "Biết React", context: "Bối cảnh", estimatedHours: o.estimatedHours ?? 10,
        candidateSlots: o.slots ?? 3, positions: o.positions ?? 1,
        opensAt: o.opensAt === undefined ? new Date(now - 24 * HOUR) : o.opensAt,
        applyDeadline: o.applyDeadline === undefined ? new Date(now + 48 * HOUR) : o.applyDeadline,
        workStartsAt: o.workStartsAt === undefined ? new Date(now + 72 * HOUR) : o.workStartsAt,
        submitDeadline: o.submitDeadline === undefined ? new Date(now + 240 * HOUR) : o.submitDeadline,
        resultsDueAt: o.resultsDueAt ?? null,
        cancelReason: status === "CANCELLED" ? "Bài toán bị hủy trong dữ liệu test" : null,
        gpaFilterEnabled: o.gpaFilter != null, minGpa: o.gpaFilter != null ? String(o.gpaFilter) : null,
    }).returning();
    const crit = o.criteria ?? [{ name: "Chất lượng mã", weight: 40 }, { name: "Đúng yêu cầu", weight: 30 }, { name: "Kiến trúc", weight: 20 }, { name: "Báo cáo", weight: 10 }];
    const criteria = await db.insert(schema.challengeCriteria).values(crit.map((c, i) => ({ challengeId: ch!.id, position: i + 1, name: c.name, weight: c.weight, category: c.category ?? "Chung" }))).returning();
    if (o.skillIds?.length) {
        await db.insert(schema.challengeSkills).values(o.skillIds.map((skillId, i) => ({ challengeId: ch!.id, skillId, kind: i === 0 ? ("REQUIRED" as const) : ("PREFERRED" as const), level: 3 })));
    }
    if (o.locked) await db.update(schema.challenges).set({ criteriaLockedAt: new Date() }).where(eqId(ch!.id));
    return { challenge: ch!, criteria };
}

import { eq } from "drizzle-orm";
const eqId = (id: string) => eq(schema.challenges.id, id);

export async function makeApplication(challengeId: string, student: Actor, status: (typeof schema.applicationStatus.enumValues)[number] = "APPLIED") {
    const [a] = await db.insert(schema.applications).values({
        challengeId, studentId: student.studentId!, status,
        shortlistedAt: ["SHORTLISTED", "SUBMITTED", "GRADED", "INTERVIEW", "SELECTED", "NOT_SELECTED", "FORFEITED"].includes(status) ? new Date() : null,
        submittedAt: ["SUBMITTED", "GRADED", "INTERVIEW", "SELECTED", "NOT_SELECTED"].includes(status) ? new Date() : null,
        statusReason: status === "REJECTED" ? "Không phù hợp" : null,
    }).returning();
    return a!;
}

export async function makeSubmission(applicationId: string, version = 1) {
    const [s] = await db.insert(schema.submissions).values({ applicationId, version, repoUrl: "https://github.com/test/repo", notes: "ghi chú" }).returning();
    return s!;
}
