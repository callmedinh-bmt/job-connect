import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/lib/db";
import { newId } from "@/lib/ids";
import { moduleLogger } from "@/lib/logger";
import { cacheDelPrefix, redis } from "@/lib/redis";
import type { Actor } from "@/lib/session";
import type { CompanyStatus } from "@/modules/common/enums";
import { AppError } from "@/modules/common/errors";
import { getSetting, setSetting, SETTING_DEFAULTS, type SettingKey } from "@/modules/common/settings";
import { audit, invalidatePublicCache, lockById, notify, withTx, type AfterCommit } from "@/modules/common/tx";
import { resolveAppeal as resolveAppealFromGrading } from "@/modules/grading/service";
import {
    createAlgorithmVersionSchema,
    createStaffSchema,
    facultyCreateSchema,
    facultyUpdateSchema,
    majorCreateSchema,
    majorUpdateSchema,
    reasonRequiredSchema,
    reportViolationSchema,
    resolveViolationReportSchema,
    reviewFeedbackSchema,
    SETTING_SCHEMAS,
    skillCreateSchema,
    skillUpdateSchema,
    toggleAiSchema,
    userLockSchema,
    verifyStudentsSchema,
    type CreateAlgorithmVersionInput,
    type CreateStaffInput,
    type FacultyCreateInput,
    type FacultyUpdateInput,
    type MajorCreateInput,
    type MajorUpdateInput,
    type ResolveViolationReportInput,
    type SkillCreateInput,
    type SkillUpdateInput,
} from "./dto";
import { assertNotSelfTarget, assertReporterActor, assertSchoolActor, assertUuidOrNotFound } from "./policy";

export {
    getAiScoreDistribution,
    getAppealDetail,
    getCompanyDetail,
    getQueueStatus,
    getSettings,
    listActiveChallenges,
    listAlgorithmVersions,
    listAppeals,
    listCompanies,
    listFaculties,
    listMajors,
    listMatchFeedback,
    listOverdueResults,
    listSkills,
    listStaff,
    listStudents,
    listViolationReports,
    queryAuditLogs,
} from "./queries";
export { commitStudentsImport, importStudentsFromExcel, previewStudentsImport } from "./import";

const log = moduleLogger("school");

function isUniqueViolation(err: unknown): boolean {
    const e = err as { code?: string; cause?: { code?: string } };
    return e?.code === "23505" || e?.cause?.code === "23505";
}

function makeSlug(raw: string): string {
    return raw
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "d")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 80);
}

function parseInput<T>(parsed: { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } }): T {
    if (parsed.success) return parsed.data;
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
        const key = issue.path.map(String).join(".") || "_";
        fields[key] ??= issue.message;
    }
    throw new AppError("VALIDATION", parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ", fields);
}

async function notifySchoolStaff(
    tx: Tx,
    after: AfterCommit,
    opts: { title: string; body: string; link?: string; dedupePrefix: string; email?: boolean },
): Promise<void> {
    const staff = await tx
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(and(eq(schema.users.role, "SCHOOL"), eq(schema.users.status, "ACTIVE")));
    for (const s of staff) {
        await notify(tx, after, {
            userId: s.id,
            type: "SYSTEM",
            title: opts.title,
            body: opts.body,
            link: opts.link,
            dedupeKey: `${opts.dedupePrefix}:${s.id}`,
            email: opts.email,
        });
    }
}

async function purgeUserRedisSessions(userId: string, dbTokens: string[]): Promise<void> {
    try {
        const activeKey = `auth:active-sessions-${userId}`;
        const rawActive = await redis.get(activeKey);
        const tokens = new Set(dbTokens);
        if (rawActive) {
            const parsed = JSON.parse(rawActive) as Array<{ token?: string }>;
            for (const item of parsed) {
                if (typeof item?.token === "string") tokens.add(item.token);
            }
        }
        const keysToDelete = [activeKey, `auth:revoked-sessions-before-${userId}`];
        for (const t of tokens) keysToDelete.push(`auth:${t}`);
        if (keysToDelete.length > 0) await redis.del(...keysToDelete);
    } catch (err) {
        log.warn({ userId, err: (err as Error).message }, "failed to purge redis auth sessions");
    }
}

const COMPANY_TRANSITION_FROM: Record<Exclude<CompanyStatus, "PENDING">, ReadonlySet<CompanyStatus>> = {
    VERIFIED: new Set(["PENDING", "REJECTED", "SUSPENDED"]),
    REJECTED: new Set(["PENDING"]),
    SUSPENDED: new Set(["VERIFIED"]),
};

const COMPANY_ACTION_META: Record<Exclude<CompanyStatus, "PENDING">, { action: string; title: string; body: string }> = {
    VERIFIED: {
        action: "company.verify",
        title: "Doanh nghiệp đã được xác minh",
        body: "Hồ sơ doanh nghiệp của bạn đã được nhà trường xác minh. Bạn có thể tạo và gửi duyệt bài toán.",
    },
    REJECTED: {
        action: "company.reject",
        title: "Yêu cầu xác minh doanh nghiệp bị từ chối",
        body: "Nhà trường chưa thể xác minh hồ sơ doanh nghiệp.",
    },
    SUSPENDED: {
        action: "company.suspend",
        title: "Tài khoản doanh nghiệp bị tạm khóa",
        body: "Doanh nghiệp của bạn đã bị tạm khóa hoạt động.",
    },
};

async function upsertCompanyVerificationRecord(
    tx: Tx,
    companyId: string,
    nextStatus: Exclude<CompanyStatus, "PENDING">,
    note: string | null,
    actorId: string,
    now: Date,
): Promise<string> {
    const [pendingVerif] = await tx
        .select({ id: schema.companyVerifications.id })
        .from(schema.companyVerifications)
        .where(and(eq(schema.companyVerifications.companyId, companyId), eq(schema.companyVerifications.status, "PENDING")))
        .orderBy(desc(schema.companyVerifications.createdAt))
        .for("update")
        .limit(1);

    const verifId = pendingVerif?.id ?? newId();
    if (pendingVerif) {
        await tx
            .update(schema.companyVerifications)
            .set({ status: nextStatus, note, reviewedBy: actorId, reviewedAt: now, updatedAt: now })
            .where(eq(schema.companyVerifications.id, pendingVerif.id));
    } else {
        await tx.insert(schema.companyVerifications).values({
            id: verifId,
            companyId,
            status: nextStatus,
            note,
            reviewedBy: actorId,
            reviewedAt: now,
        });
    }
    return verifId;
}

async function transitionCompanyStatus(
    actor: Actor,
    companyId: string,
    nextStatus: Exclude<CompanyStatus, "PENDING">,
    noteOrReason?: string,
): Promise<void> {
    assertSchoolActor(actor);
    assertUuidOrNotFound(companyId, "Không tìm thấy doanh nghiệp");

    await withTx(async (tx, after) => {
        const company = await lockById(tx, schema.companies, companyId);
        if (!company) throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");
        if (!COMPANY_TRANSITION_FROM[nextStatus].has(company.status)) {
            throw new AppError("INVALID_TRANSITION", `Không thể chuyển doanh nghiệp từ ${company.status} sang ${nextStatus}`);
        }

        const now = new Date();
        const note = noteOrReason?.trim() || null;
        const verifiedAt = nextStatus === "VERIFIED" ? now : nextStatus === "REJECTED" ? null : company.verifiedAt;
        await tx.update(schema.companies).set({ status: nextStatus, verifiedAt, updatedAt: now }).where(eq(schema.companies.id, companyId));

        const verifId = await upsertCompanyVerificationRecord(tx, companyId, nextStatus, note, actor.id, now);
        const meta = COMPANY_ACTION_META[nextStatus];
        await audit(tx, {
            actorId: actor.id,
            action: meta.action,
            entityType: "company",
            entityId: companyId,
            before: { status: company.status },
            after: { status: nextStatus, note },
            requestId: actor.requestId,
        });

        const members = await tx
            .select({ userId: schema.companyMembers.userId })
            .from(schema.companyMembers)
            .where(eq(schema.companyMembers.companyId, companyId));
        for (const m of members) {
            await notify(tx, after, {
                userId: m.userId,
                type: "COMPANY_VERIFICATION",
                title: meta.title,
                body: note ? `${meta.body} Lý do/Ghi chú: ${note}` : meta.body,
                link: "/company",
                dedupeKey: `company_verif:${verifId}:${nextStatus}:${m.userId}`,
            });
        }
        after.push(() => invalidatePublicCache());
    });
}

/** Xác minh doanh nghiệp (PENDING/REJECTED/SUSPENDED → VERIFIED). */
export async function verifyCompany(actor: Actor, companyId: string, note?: string): Promise<void> {
    await transitionCompanyStatus(actor, companyId, "VERIFIED", note);
}

/** Từ chối xác minh doanh nghiệp (PENDING → REJECTED, bắt buộc lý do). */
export async function rejectCompany(actor: Actor, companyId: string, reason: string): Promise<void> {
    const parsed = parseInput(reasonRequiredSchema.safeParse({ reason }));
    await transitionCompanyStatus(actor, companyId, "REJECTED", parsed.reason);
}

/** Tạm khóa doanh nghiệp (VERIFIED → SUSPENDED, bắt buộc lý do). */
export async function suspendCompany(actor: Actor, companyId: string, reason: string): Promise<void> {
    const parsed = parseInput(reasonRequiredSchema.safeParse({ reason }));
    await transitionCompanyStatus(actor, companyId, "SUSPENDED", parsed.reason);
}

/** Xác minh một sinh viên. */
export async function verifyStudent(actor: Actor, studentId: string): Promise<{ verified: number }> {
    assertSchoolActor(actor);
    assertUuidOrNotFound(studentId, "Không tìm thấy hồ sơ sinh viên");
    return verifyStudents(actor, [studentId]);
}

/** Xác minh hàng loạt sinh viên theo danh sách ID. */
export async function verifyStudents(actor: Actor, studentIds: string[]): Promise<{ verified: number }> {
    assertSchoolActor(actor);
    const parsed = parseInput(verifyStudentsSchema.safeParse({ studentIds }));
    const sortedIds = [...new Set(parsed.studentIds)].sort();

    const verified = await withTx(async (tx, after) => {
        const profiles = await tx
            .select()
            .from(schema.studentProfiles)
            .where(inArray(schema.studentProfiles.id, sortedIds))
            .orderBy(asc(schema.studentProfiles.id))
            .for("update");
        if (profiles.length !== sortedIds.length) {
            throw new AppError("NOT_FOUND", "Không tìm thấy một hoặc nhiều hồ sơ sinh viên");
        }

        const unverified = profiles.filter((p) => p.verifiedAt === null);
        if (unverified.length === 0) return 0;

        const now = new Date();
        const idsToUpdate = unverified.map((p) => p.id);
        await tx
            .update(schema.studentProfiles)
            .set({ verifiedAt: now, verifiedBy: actor.id, updatedAt: now })
            .where(inArray(schema.studentProfiles.id, idsToUpdate));

        for (const p of unverified) {
            await audit(tx, {
                actorId: actor.id,
                action: "student.verify",
                entityType: "student_profile",
                entityId: p.id,
                before: { verifiedAt: null },
                after: { verifiedAt: now.toISOString(), verifiedBy: actor.id },
                requestId: actor.requestId,
            });
            await notify(tx, after, {
                userId: p.userId,
                type: "STUDENT_VERIFICATION",
                title: "Hồ sơ sinh viên đã được xác minh",
                body: "Nhà trường đã xác minh hồ sơ sinh viên của bạn. Bạn có thể ứng tuyển vào các bài toán mở.",
                link: "/student/profile",
                dedupeKey: `student_verify:${p.id}`,
            });
        }
        return unverified.length;
    });

    return { verified };
}

async function setUserStatus(
    actor: Actor,
    userId: string,
    targetStatus: "LOCKED" | "ACTIVE",
    reason?: string,
    requiredRole?: "SCHOOL",
): Promise<void> {
    assertSchoolActor(actor);
    assertUuidOrNotFound(userId, "Không tìm thấy người dùng");
    if (targetStatus === "LOCKED") {
        assertNotSelfTarget(actor.id, userId, "Không thể tự khóa tài khoản của chính mình");
    }
    const parsed = parseInput(userLockSchema.safeParse({ reason }));

    await withTx(async (tx, after) => {
        const user = await lockById(tx, schema.users, userId);
        if (!user || (requiredRole && user.role !== requiredRole)) {
            throw new AppError("NOT_FOUND", "Không tìm thấy người dùng");
        }
        if (user.status === targetStatus) {
            throw new AppError("INVALID_TRANSITION", targetStatus === "LOCKED" ? "Tài khoản đã bị khóa trước đó" : "Tài khoản đang hoạt động");
        }

        const now = new Date();
        await tx.update(schema.users).set({ status: targetStatus, updatedAt: now }).where(eq(schema.users.id, userId));

        if (targetStatus === "LOCKED") {
            const deletedSessions = await tx
                .delete(schema.sessions)
                .where(eq(schema.sessions.userId, userId))
                .returning({ token: schema.sessions.token });
            const dbTokens = deletedSessions.map((s) => s.token);
            after.push(() => purgeUserRedisSessions(userId, dbTokens));
        }

        await audit(tx, {
            actorId: actor.id,
            action: targetStatus === "LOCKED" ? "user.lock" : "user.unlock",
            entityType: "user",
            entityId: userId,
            before: { status: user.status },
            after: { status: targetStatus, reason: parsed.reason ?? null },
            requestId: actor.requestId,
        });

        await notify(tx, after, {
            userId,
            type: "SYSTEM",
            title: targetStatus === "LOCKED" ? "Tài khoản đã bị khóa" : "Tài khoản đã được mở khóa",
            body: parsed.reason ? `Lý do: ${parsed.reason}` : targetStatus === "LOCKED" ? "Tài khoản của bạn đã bị nhà trường tạm khóa." : "Tài khoản của bạn đã được kích hoạt lại.",
            dedupeKey: `user_status:${userId}:${targetStatus}:${now.getTime()}`,
            email: false,
        });
    });
}

/** Khóa tài khoản người dùng và xóa toàn bộ phiên đăng nhập (DB + Redis auth:*). */
export async function lockUser(actor: Actor, userId: string, reason?: string): Promise<void> {
    await setUserStatus(actor, userId, "LOCKED", reason);
}

/** Mở khóa tài khoản người dùng. */
export async function unlockUser(actor: Actor, userId: string, reason?: string): Promise<void> {
    await setUserStatus(actor, userId, "ACTIVE", reason);
}

/** Tạo khoa mới. */
export async function createFaculty(actor: Actor, input: FacultyCreateInput): Promise<{ id: string }> {
    assertSchoolActor(actor);
    const data = parseInput(facultyCreateSchema.safeParse(input));

    const id = await withTx(async (tx) => {
        let schoolId = data.schoolId;
        if (schoolId) {
            const [s] = await tx.select({ id: schema.schools.id }).from(schema.schools).where(eq(schema.schools.id, schoolId)).limit(1);
            if (!s) throw new AppError("NOT_FOUND", "Không tìm thấy trường");
        } else {
            const [s] = await tx.select({ id: schema.schools.id }).from(schema.schools).orderBy(asc(schema.schools.createdAt)).limit(1);
            if (!s) throw new AppError("NOT_FOUND", "Hệ thống chưa có thông tin trường");
            schoolId = s.id;
        }

        const facultyId = newId();
        try {
            await tx.insert(schema.faculties).values({ id: facultyId, schoolId, name: data.name, code: data.code });
        } catch (err) {
            if (isUniqueViolation(err)) throw new AppError("CONFLICT", "Mã khoa đã tồn tại trong trường này");
            throw err;
        }

        await audit(tx, {
            actorId: actor.id,
            action: "faculty.create",
            entityType: "faculty",
            entityId: facultyId,
            after: { schoolId, name: data.name, code: data.code },
            requestId: actor.requestId,
        });
        return facultyId;
    });
    return { id };
}

/** Cập nhật thông tin khoa. */
export async function updateFaculty(actor: Actor, facultyId: string, input: FacultyUpdateInput): Promise<void> {
    assertSchoolActor(actor);
    assertUuidOrNotFound(facultyId, "Không tìm thấy khoa");
    const data = parseInput(facultyUpdateSchema.safeParse(input));

    await withTx(async (tx) => {
        const current = await lockById(tx, schema.faculties, facultyId);
        if (!current) throw new AppError("NOT_FOUND", "Không tìm thấy khoa");
        try {
            await tx
                .update(schema.faculties)
                .set({ ...data, updatedAt: new Date() })
                .where(eq(schema.faculties.id, facultyId));
        } catch (err) {
            if (isUniqueViolation(err)) throw new AppError("CONFLICT", "Mã khoa đã tồn tại trong trường này");
            throw err;
        }
        await audit(tx, {
            actorId: actor.id,
            action: "faculty.update",
            entityType: "faculty",
            entityId: facultyId,
            before: { name: current.name, code: current.code },
            after: data,
            requestId: actor.requestId,
        });
    });
}

/** Xóa khoa (chặn nếu đang có ngành hoặc sinh viên). */
export async function deleteFaculty(actor: Actor, facultyId: string): Promise<void> {
    assertSchoolActor(actor);
    assertUuidOrNotFound(facultyId, "Không tìm thấy khoa");

    await withTx(async (tx) => {
        const current = await lockById(tx, schema.faculties, facultyId);
        if (!current) throw new AppError("NOT_FOUND", "Không tìm thấy khoa");

        const [[majorUsed], [studentUsed]] = await Promise.all([
            tx.select({ id: schema.majors.id }).from(schema.majors).where(eq(schema.majors.facultyId, facultyId)).limit(1),
            tx.select({ id: schema.studentProfiles.id }).from(schema.studentProfiles).where(eq(schema.studentProfiles.facultyId, facultyId)).limit(1),
        ]);
        if (majorUsed || studentUsed) {
            throw new AppError("CONFLICT", "Khoa đang được sử dụng bởi ngành học hoặc sinh viên, không thể xóa");
        }

        await tx.delete(schema.faculties).where(eq(schema.faculties.id, facultyId));
        await audit(tx, {
            actorId: actor.id,
            action: "faculty.delete",
            entityType: "faculty",
            entityId: facultyId,
            before: { name: current.name, code: current.code },
            requestId: actor.requestId,
        });
    });
}

/** Tạo ngành học mới. */
export async function createMajor(actor: Actor, input: MajorCreateInput): Promise<{ id: string }> {
    assertSchoolActor(actor);
    const data = parseInput(majorCreateSchema.safeParse(input));

    const id = await withTx(async (tx) => {
        const [faculty] = await tx.select({ id: schema.faculties.id }).from(schema.faculties).where(eq(schema.faculties.id, data.facultyId)).limit(1);
        if (!faculty) throw new AppError("NOT_FOUND", "Không tìm thấy khoa");

        const majorId = newId();
        try {
            await tx.insert(schema.majors).values({ id: majorId, facultyId: data.facultyId, name: data.name, code: data.code });
        } catch (err) {
            if (isUniqueViolation(err)) throw new AppError("CONFLICT", "Mã ngành đã tồn tại trong khoa này");
            throw err;
        }
        await audit(tx, {
            actorId: actor.id,
            action: "major.create",
            entityType: "major",
            entityId: majorId,
            after: data,
            requestId: actor.requestId,
        });
        return majorId;
    });
    return { id };
}

/** Cập nhật thông tin ngành học. */
export async function updateMajor(actor: Actor, majorId: string, input: MajorUpdateInput): Promise<void> {
    assertSchoolActor(actor);
    assertUuidOrNotFound(majorId, "Không tìm thấy ngành học");
    const data = parseInput(majorUpdateSchema.safeParse(input));

    await withTx(async (tx) => {
        const current = await lockById(tx, schema.majors, majorId);
        if (!current) throw new AppError("NOT_FOUND", "Không tìm thấy ngành học");
        if (data.facultyId) {
            const [faculty] = await tx.select({ id: schema.faculties.id }).from(schema.faculties).where(eq(schema.faculties.id, data.facultyId)).limit(1);
            if (!faculty) throw new AppError("NOT_FOUND", "Không tìm thấy khoa");
        }
        try {
            await tx.update(schema.majors).set({ ...data, updatedAt: new Date() }).where(eq(schema.majors.id, majorId));
        } catch (err) {
            if (isUniqueViolation(err)) throw new AppError("CONFLICT", "Mã ngành đã tồn tại trong khoa này");
            throw err;
        }
        await audit(tx, {
            actorId: actor.id,
            action: "major.update",
            entityType: "major",
            entityId: majorId,
            before: { facultyId: current.facultyId, name: current.name, code: current.code },
            after: data,
            requestId: actor.requestId,
        });
    });
}

/** Xóa ngành học (chặn nếu đang có sinh viên hoặc bài toán tham chiếu). */
export async function deleteMajor(actor: Actor, majorId: string): Promise<void> {
    assertSchoolActor(actor);
    assertUuidOrNotFound(majorId, "Không tìm thấy ngành học");

    await withTx(async (tx) => {
        const current = await lockById(tx, schema.majors, majorId);
        if (!current) throw new AppError("NOT_FOUND", "Không tìm thấy ngành học");

        const [[studentUsed], [challengeUsed]] = await Promise.all([
            tx.select({ id: schema.studentProfiles.id }).from(schema.studentProfiles).where(eq(schema.studentProfiles.majorId, majorId)).limit(1),
            tx.select({ id: schema.challenges.id }).from(schema.challenges).where(sql`${majorId}::uuid = ANY(${schema.challenges.targetMajorIds})`).limit(1),
        ]);
        if (studentUsed || challengeUsed) {
            throw new AppError("CONFLICT", "Ngành học đang được sử dụng, không thể xóa");
        }

        await tx.delete(schema.majors).where(eq(schema.majors.id, majorId));
        await audit(tx, {
            actorId: actor.id,
            action: "major.delete",
            entityType: "major",
            entityId: majorId,
            before: { facultyId: current.facultyId, name: current.name, code: current.code },
            requestId: actor.requestId,
        });
    });
}

/** Tạo kỹ năng mới. */
export async function createSkill(actor: Actor, input: SkillCreateInput): Promise<{ id: string }> {
    assertSchoolActor(actor);
    const data = parseInput(skillCreateSchema.safeParse(input));
    const slug = data.slug ? makeSlug(data.slug) : makeSlug(data.name);
    if (!slug) throw new AppError("VALIDATION", "Slug kỹ năng không hợp lệ");

    const id = await withTx(async (tx) => {
        const skillId = newId();
        try {
            await tx.insert(schema.skills).values({ id: skillId, name: data.name, slug, category: data.category });
        } catch (err) {
            if (isUniqueViolation(err)) throw new AppError("CONFLICT", "Kỹ năng với slug này đã tồn tại");
            throw err;
        }
        await audit(tx, {
            actorId: actor.id,
            action: "skill.create",
            entityType: "skill",
            entityId: skillId,
            after: { name: data.name, slug, category: data.category },
            requestId: actor.requestId,
        });
        return skillId;
    });
    return { id };
}

/** Cập nhật kỹ năng. */
export async function updateSkill(actor: Actor, skillId: string, input: SkillUpdateInput): Promise<void> {
    assertSchoolActor(actor);
    assertUuidOrNotFound(skillId, "Không tìm thấy kỹ năng");
    const data = parseInput(skillUpdateSchema.safeParse(input));
    const nextSlug = data.slug !== undefined ? makeSlug(data.slug) : undefined;
    if (nextSlug !== undefined && !nextSlug) throw new AppError("VALIDATION", "Slug kỹ năng không hợp lệ");

    await withTx(async (tx) => {
        const current = await lockById(tx, schema.skills, skillId);
        if (!current) throw new AppError("NOT_FOUND", "Không tìm thấy kỹ năng");
        const patch = { ...data, ...(nextSlug !== undefined ? { slug: nextSlug } : {}), updatedAt: new Date() };
        try {
            await tx.update(schema.skills).set(patch).where(eq(schema.skills.id, skillId));
        } catch (err) {
            if (isUniqueViolation(err)) throw new AppError("CONFLICT", "Kỹ năng với slug này đã tồn tại");
            throw err;
        }
        await audit(tx, {
            actorId: actor.id,
            action: "skill.update",
            entityType: "skill",
            entityId: skillId,
            before: { name: current.name, slug: current.slug, category: current.category },
            after: patch,
            requestId: actor.requestId,
        });
    });
}

/** Xóa kỹ năng (chặn nếu đang được dùng ở sinh viên, dự án hoặc bài toán). */
export async function deleteSkill(actor: Actor, skillId: string): Promise<void> {
    assertSchoolActor(actor);
    assertUuidOrNotFound(skillId, "Không tìm thấy kỹ năng");

    await withTx(async (tx) => {
        const current = await lockById(tx, schema.skills, skillId);
        if (!current) throw new AppError("NOT_FOUND", "Không tìm thấy kỹ năng");

        const [[studentUsed], [challengeUsed], [projectUsed]] = await Promise.all([
            tx.select({ id: schema.studentSkills.id }).from(schema.studentSkills).where(eq(schema.studentSkills.skillId, skillId)).limit(1),
            tx.select({ id: schema.challengeSkills.id }).from(schema.challengeSkills).where(eq(schema.challengeSkills.skillId, skillId)).limit(1),
            tx.select({ id: schema.studentProjects.id }).from(schema.studentProjects).where(sql`${skillId}::uuid = ANY(${schema.studentProjects.skillIds})`).limit(1),
        ]);
        if (studentUsed || challengeUsed || projectUsed) {
            throw new AppError("CONFLICT", "Kỹ năng đang được sử dụng, không thể xóa");
        }

        await tx.delete(schema.skills).where(eq(schema.skills.id, skillId));
        await audit(tx, {
            actorId: actor.id,
            action: "skill.delete",
            entityType: "skill",
            entityId: skillId,
            before: { name: current.name, slug: current.slug, category: current.category },
            requestId: actor.requestId,
        });
    });
}

/** Cập nhật một cài đặt hệ thống theo khóa trong SETTING_DEFAULTS với kiểm tra Zod và audit. */
export async function updateSetting<K extends SettingKey>(actor: Actor, key: K, value: unknown): Promise<{ key: K; value: unknown }> {
    assertSchoolActor(actor);
    if (!(key in SETTING_DEFAULTS)) {
        throw new AppError("VALIDATION", "Khóa cài đặt không hợp lệ");
    }
    const parsedValue = parseInput(SETTING_SCHEMAS[key].safeParse(value));

    if (key === "match.cosineLow") {
        const high = await getSetting("match.cosineHigh");
        if ((parsedValue as number) >= high) throw new AppError("VALIDATION", "Ngưỡng cosineLow phải nhỏ hơn cosineHigh");
    } else if (key === "match.cosineHigh") {
        const low = await getSetting("match.cosineLow");
        if ((parsedValue as number) <= low) throw new AppError("VALIDATION", "Ngưỡng cosineHigh phải lớn hơn cosineLow");
    }

    await withTx(async (tx, after) => {
        const [existing] = await tx.select({ value: schema.systemSettings.value }).from(schema.systemSettings).where(eq(schema.systemSettings.key, key)).limit(1);
        const beforeVal = existing ? existing.value : SETTING_DEFAULTS[key];
        await setSetting(tx, key, parsedValue, actor.id);
        await audit(tx, {
            actorId: actor.id,
            action: "setting.update",
            entityType: "system_setting",
            entityId: key,
            before: { value: beforeVal },
            after: { value: parsedValue },
            requestId: actor.requestId,
        });
        after.push(() => cacheDelPrefix("settings:"));
    });

    return { key, value: parsedValue };
}

/** Tạo tài khoản cán bộ nhà trường (SCHOOL), trả về mật khẩu tạm một lần, hash bằng better-auth/crypto. */
export async function createStaffAccount(
    actor: Actor,
    input: CreateStaffInput,
): Promise<{ id: string; name: string; email: string; role: "SCHOOL"; status: "ACTIVE"; temporaryPassword: string }> {
    assertSchoolActor(actor);
    const data = parseInput(createStaffSchema.safeParse(input));

    const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, data.email)).limit(1);
    if (existing) throw new AppError("CONFLICT", "Email đã được đăng ký");

    const temporaryPassword = `${randomBytes(9).toString("base64url")}A1!`;
    const passwordHash = await hashPassword(temporaryPassword);
    const userId = newId();

    await withTx(async (tx, after) => {
        try {
            await tx.insert(schema.users).values({
                id: userId,
                name: data.name,
                email: data.email,
                emailVerified: true,
                role: "SCHOOL",
                status: "ACTIVE",
            });
        } catch (err) {
            if (isUniqueViolation(err)) throw new AppError("CONFLICT", "Email đã được đăng ký");
            throw err;
        }
        await tx.insert(schema.accounts).values({
            id: newId(),
            accountId: userId,
            providerId: "credential",
            userId,
            password: passwordHash,
        });
        await audit(tx, {
            actorId: actor.id,
            action: "staff.create",
            entityType: "user",
            entityId: userId,
            after: { name: data.name, email: data.email, role: "SCHOOL" },
            requestId: actor.requestId,
        });
        await notify(tx, after, {
            userId,
            type: "SYSTEM",
            title: "Tài khoản cán bộ nhà trường đã được tạo",
            body: "Tài khoản cán bộ của bạn đã được kích hoạt. Vui lòng đổi mật khẩu sau khi đăng nhập.",
            link: "/school",
            dedupeKey: `staff_created:${userId}`,
            email: false,
        });
    });

    return { id: userId, name: data.name, email: data.email, role: "SCHOOL", status: "ACTIVE", temporaryPassword };
}

/** Khóa tài khoản cán bộ SCHOOL. */
export async function lockStaffAccount(actor: Actor, userId: string, reason?: string): Promise<void> {
    await setUserStatus(actor, userId, "LOCKED", reason, "SCHOOL");
}

/** Mở khóa tài khoản cán bộ SCHOOL. */
export async function unlockStaffAccount(actor: Actor, userId: string, reason?: string): Promise<void> {
    await setUserStatus(actor, userId, "ACTIVE", reason, "SCHOOL");
}

/** Xử lý phúc tra (gọi trực tiếp grading service, không viết lại). */
export async function resolveAppeal(
    actor: Actor,
    appealId: string,
    decision: "UPHELD" | "ADJUSTED",
    resolution: string,
): Promise<void> {
    return resolveAppealFromGrading(actor, appealId, decision, resolution);
}

/** Sinh viên hoặc doanh nghiệp gửi báo cáo vi phạm cho một bài toán. */
export async function reportViolation(actor: Actor, challengeId: string, reason: string): Promise<{ id: string }> {
    assertReporterActor(actor);
    assertUuidOrNotFound(challengeId, "Không tìm thấy bài toán");
    const data = parseInput(reportViolationSchema.safeParse({ challengeId, reason }));

    const reportId = await withTx(async (tx, after) => {
        const [challenge] = await tx
            .select({ id: schema.challenges.id, title: schema.challenges.title })
            .from(schema.challenges)
            .where(eq(schema.challenges.id, data.challengeId))
            .limit(1);
        if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");

        const id = newId();
        await tx.insert(schema.violationReports).values({
            id,
            reporterId: actor.id,
            challengeId: challenge.id,
            reason: data.reason,
            status: "OPEN",
        });
        await audit(tx, {
            actorId: actor.id,
            action: "violation_report.create",
            entityType: "violation_report",
            entityId: id,
            after: { challengeId: challenge.id, status: "OPEN" },
            requestId: actor.requestId,
        });
        await notifySchoolStaff(tx, after, {
            title: `Báo cáo vi phạm mới: "${challenge.title}"`,
            body: data.reason.slice(0, 200),
            link: `/school/reports`,
            dedupePrefix: `violation_report:${id}`,
        });
        return id;
    });

    return { id: reportId };
}

/** Nhà trường xử lý báo cáo vi phạm (RESOLVED / DISMISSED + resolution). */
export async function resolveViolationReport(
    actor: Actor,
    reportId: string,
    input: ResolveViolationReportInput,
): Promise<void> {
    assertSchoolActor(actor);
    assertUuidOrNotFound(reportId, "Không tìm thấy báo cáo vi phạm");
    const data = parseInput(resolveViolationReportSchema.safeParse(input));

    await withTx(async (tx, after) => {
        const report = await lockById(tx, schema.violationReports, reportId);
        if (!report) throw new AppError("NOT_FOUND", "Không tìm thấy báo cáo vi phạm");
        if (report.status !== "OPEN") {
            throw new AppError("INVALID_TRANSITION", "Báo cáo vi phạm đã được xử lý trước đó");
        }

        await tx
            .update(schema.violationReports)
            .set({ status: data.status, resolution: data.resolution, updatedAt: new Date() })
            .where(eq(schema.violationReports.id, reportId));

        await audit(tx, {
            actorId: actor.id,
            action: "violation_report.resolve",
            entityType: "violation_report",
            entityId: reportId,
            before: { status: report.status },
            after: { status: data.status, resolution: data.resolution },
            requestId: actor.requestId,
        });

        await notify(tx, after, {
            userId: report.reporterId,
            type: "SYSTEM",
            title: data.status === "RESOLVED" ? "Báo cáo vi phạm đã được xử lý" : "Báo cáo vi phạm đã được đóng",
            body: data.resolution,
            dedupeKey: `violation_resolved:${reportId}`,
        });
    });
}

/** Đánh dấu phản hồi điểm AI là đã xem (REVIEWED). */
export async function markMatchFeedbackReviewed(actor: Actor, feedbackId: string, note?: string): Promise<void> {
    assertSchoolActor(actor);
    assertUuidOrNotFound(feedbackId, "Không tìm thấy phản hồi điểm AI");
    const parsed = parseInput(reviewFeedbackSchema.safeParse({ note }));

    await withTx(async (tx, after) => {
        const fb = await lockById(tx, schema.matchFeedback, feedbackId);
        if (!fb) throw new AppError("NOT_FOUND", "Không tìm thấy phản hồi điểm AI");
        if (fb.status === "REVIEWED") {
            throw new AppError("INVALID_TRANSITION", "Phản hồi đã được đánh dấu đã xem trước đó");
        }

        await tx.update(schema.matchFeedback).set({ status: "REVIEWED", updatedAt: new Date() }).where(eq(schema.matchFeedback.id, feedbackId));
        await audit(tx, {
            actorId: actor.id,
            action: "ai_feedback.review",
            entityType: "match_feedback",
            entityId: feedbackId,
            before: { status: fb.status },
            after: { status: "REVIEWED", note: parsed.note ?? null },
            requestId: actor.requestId,
        });
        await notify(tx, after, {
            userId: fb.userId,
            type: "AI_FEEDBACK",
            title: "Phản hồi điểm AI đã được nhà trường xem xét",
            body: parsed.note ?? "Nhà trường đã ghi nhận phản hồi của bạn về điểm phù hợp AI.",
            dedupeKey: `ai_feedback_reviewed:${feedbackId}`,
        });
    });
}

/** Tạo phiên bản thuật toán matching mới (tổng trọng số 100, bắt buộc lý do), cập nhật setting, KHÔNG sửa điểm cũ. */
export async function createAlgorithmVersion(
    actor: Actor,
    input: CreateAlgorithmVersionInput,
): Promise<{ id: string; version: number; weights: CreateAlgorithmVersionInput["weights"] }> {
    assertSchoolActor(actor);
    const data = parseInput(createAlgorithmVersionSchema.safeParse(input));
    const currentVersionSetting = await getSetting("match.algorithmVersion");
    const currentWeightsSetting = await getSetting("match.weights");

    const created = await withTx(async (tx, after) => {
        // Khóa advisory trong transaction để đánh số version tuần tự khi gọi đồng thời
        await tx.execute(sql`SELECT pg_advisory_xact_lock(904201)`);
        const [maxRow] = await tx.select({ maxVer: sql<number>`coalesce(max(${schema.algorithmVersions.version}), 0)::int` }).from(schema.algorithmVersions);
        const nextVersion = Math.max(maxRow?.maxVer ?? 0, currentVersionSetting) + 1;

        const id = newId();
        await tx.insert(schema.algorithmVersions).values({
            id,
            version: nextVersion,
            weights: data.weights,
            reason: data.reason,
            createdBy: actor.id,
        });
        await setSetting(tx, "match.weights", data.weights, actor.id);
        await setSetting(tx, "match.algorithmVersion", nextVersion, actor.id);

        await audit(tx, {
            actorId: actor.id,
            action: "ai_algorithm.create_version",
            entityType: "algorithm_version",
            entityId: String(nextVersion),
            before: { version: currentVersionSetting, weights: currentWeightsSetting },
            after: { version: nextVersion, weights: data.weights, reason: data.reason },
            requestId: actor.requestId,
        });
        await notifySchoolStaff(tx, after, {
            title: `Cập nhật thuật toán so khớp phiên bản ${nextVersion}`,
            body: data.reason,
            link: "/school/ai",
            dedupePrefix: `algo_version:${nextVersion}`,
            email: false,
        });
        after.push(() => cacheDelPrefix("settings:"));
        return { id, version: nextVersion, weights: data.weights };
    });

    return created;
}

/** Bật/tắt công tắc AI matching toàn hệ thống (match.enabled). */
export async function setAiMatchingEnabled(actor: Actor, enabled: boolean): Promise<{ enabled: boolean }> {
    assertSchoolActor(actor);
    const data = parseInput(toggleAiSchema.safeParse({ enabled }));
    await updateSetting(actor, "match.enabled", data.enabled);
    return { enabled: data.enabled };
}
