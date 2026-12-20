import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import type { ZodError } from "zod";
import { db, schema, type DbOrTx, type Tx } from "@/lib/db";
import { newId } from "@/lib/ids";
import { moduleLogger } from "@/lib/logger";
import { enqueue } from "@/lib/queue";
import type { Actor } from "@/lib/session";
import { getStorage } from "@/lib/storage";
import { buildProfileSnapshot } from "../application/snapshot";
import { AppError } from "../common/errors";
import { getSetting } from "../common/settings";
import { audit, lockById, withTx, type AfterCommit } from "../common/tx";
import { saveUpload } from "../files/service";
import { ensureStudentProfile } from "../identity/service";
import { computeCompleteness, computeCompletenessBreakdown } from "./completeness";
import {
    cvUpdateSchema,
    projectCreateSchema,
    projectUpdateSchema,
    studentSettingsSchema,
    updateProfileSchema,
    updateSkillSchema,
    upsertSkillSchema,
    type CvUpdateInput,
    type ProjectCreateInput,
    type ProjectUpdateInput,
    type StudentSettingsInput,
    type UpdateProfileInput,
    type UpdateSkillInput,
    type UpsertSkillInput,
} from "./dto";
import { assertStudentOwnership, assertStudentRole, assertUuidOrNotFound, requireStudentId } from "./policy";

const log = moduleLogger("student");

function zodFields(err: ZodError): Record<string, string> {
    const out: Record<string, string> = {};
    for (const i of err.issues) out[i.path.join(".") || "_"] ??= i.message;
    return out;
}

function isPgCode(err: unknown, code: string): boolean {
    const e = err as { code?: string; cause?: { code?: string } };
    return e?.code === code || e?.cause?.code === code;
}

async function loadHashAndCounts(dbOrTx: DbOrTx, studentId: string) {
    const [profile] = await dbOrTx
        .select()
        .from(schema.studentProfiles)
        .where(eq(schema.studentProfiles.id, studentId))
        .limit(1);
    if (!profile) throw new AppError("NOT_FOUND", "Không tìm thấy hồ sơ sinh viên");

    const [skills, projects, cvsRow] = await Promise.all([
        dbOrTx
            .select({
                skillId: schema.studentSkills.skillId,
                name: schema.skills.name,
                level: schema.studentSkills.level,
                evidenceUrl: schema.studentSkills.evidenceUrl,
            })
            .from(schema.studentSkills)
            .innerJoin(schema.skills, eq(schema.studentSkills.skillId, schema.skills.id))
            .where(eq(schema.studentSkills.studentId, studentId))
            .orderBy(asc(schema.studentSkills.skillId)),
        dbOrTx
            .select({
                id: schema.studentProjects.id,
                kind: schema.studentProjects.kind,
                title: schema.studentProjects.title,
                description: schema.studentProjects.description,
                skillIds: schema.studentProjects.skillIds,
            })
            .from(schema.studentProjects)
            .where(eq(schema.studentProjects.studentId, studentId))
            .orderBy(asc(schema.studentProjects.id)),
        dbOrTx
            .select({ count: sql<number>`count(*)::int` })
            .from(schema.studentCvs)
            .where(eq(schema.studentCvs.studentId, studentId)),
    ]);

    const cvsCount = cvsRow[0]?.count ?? 0;
    const completeness = computeCompleteness({
        headline: profile.headline,
        bio: profile.bio,
        phone: profile.phone,
        studentCode: profile.studentCode,
        facultyId: profile.facultyId,
        majorId: profile.majorId,
        yearOfStudy: profile.yearOfStudy,
        goal: profile.goal,
        skillsCount: skills.length,
        projectsCount: projects.length,
        cvsCount,
        githubUrl: profile.githubUrl,
    });

    const normalized = JSON.stringify({
        majorId: profile.majorId,
        yearOfStudy: profile.yearOfStudy,
        headline: profile.headline.trim(),
        bio: profile.bio.trim(),
        goal: profile.goal.trim(),
        hoursPerWeek: profile.hoursPerWeek,
        preferredLocation: profile.preferredLocation?.trim() ?? null,
        openToRemote: profile.openToRemote,
        skills: skills.map((s) => ({ skillId: s.skillId, name: s.name, level: s.level })),
        projects: projects.map((p) => ({
            kind: p.kind,
            title: p.title.trim(),
            description: p.description.trim(),
            skillIds: [...p.skillIds].sort(),
        })),
    });
    const contentHash = createHash("sha256").update(normalized).digest("hex");

    return { profile, completeness, contentHash };
}

async function syncCompletenessAndHash(tx: Tx, after: AfterCommit, studentId: string, now: Date) {
    const { profile, completeness, contentHash } = await loadHashAndCounts(tx, studentId);
    const hashChanged = contentHash !== profile.contentHash;
    if (completeness !== profile.completeness || hashChanged) {
        await tx
            .update(schema.studentProfiles)
            .set({ completeness, contentHash, updatedAt: now })
            .where(eq(schema.studentProfiles.id, studentId));
    }
    if (hashChanged) {
        after.push(() => enqueue("embed.profile", { studentId }, { jobId: `embed-profile-${studentId}-${contentHash.slice(0, 12)}` }));
    }
    return { completeness, contentHash, hashChanged };
}

async function ensureValidSkillIds(tx: Tx, skillIds: string[]): Promise<string[]> {
    const unique = [...new Set(skillIds)];
    if (unique.length === 0) return [];
    const found = await tx
        .select({ id: schema.skills.id })
        .from(schema.skills)
        .where(inArray(schema.skills.id, unique));
    if (found.length !== unique.length) {
        throw new AppError("VALIDATION", "Danh sách kỹ năng chứa mã không tồn tại", {
            skillIds: "Kỹ năng không hợp lệ",
        });
    }
    return unique;
}

/** Lấy đầy đủ hồ sơ của chính sinh viên đang đăng nhập. */
export async function getMyProfile(actor: Actor) {
    const existingId = assertStudentRole(actor);
    const ensured = existingId ? null : await ensureStudentProfile(actor.id);
    const studentId = existingId ?? ensured!.id;

    const [header] = await db
        .select({
            id: schema.studentProfiles.id,
            userId: schema.studentProfiles.userId,
            name: schema.users.name,
            email: schema.users.email,
            schoolId: schema.studentProfiles.schoolId,
            schoolName: schema.schools.name,
            facultyId: schema.studentProfiles.facultyId,
            facultyName: schema.faculties.name,
            majorId: schema.studentProfiles.majorId,
            majorName: schema.majors.name,
            studentCode: schema.studentProfiles.studentCode,
            yearOfStudy: schema.studentProfiles.yearOfStudy,
            gpa: schema.studentProfiles.gpa,
            phone: schema.studentProfiles.phone,
            headline: schema.studentProfiles.headline,
            bio: schema.studentProfiles.bio,
            goal: schema.studentProfiles.goal,
            hoursPerWeek: schema.studentProfiles.hoursPerWeek,
            preferredLocation: schema.studentProfiles.preferredLocation,
            openToRemote: schema.studentProfiles.openToRemote,
            githubUrl: schema.studentProfiles.githubUrl,
            linkedinUrl: schema.studentProfiles.linkedinUrl,
            verifiedAt: schema.studentProfiles.verifiedAt,
            shareResultsEnabled: schema.studentProfiles.shareResultsEnabled,
            aiScoreVisible: schema.studentProfiles.aiScoreVisible,
            completeness: schema.studentProfiles.completeness,
            contentHash: schema.studentProfiles.contentHash,
            updatedAt: schema.studentProfiles.updatedAt,
        })
        .from(schema.studentProfiles)
        .innerJoin(schema.users, eq(schema.studentProfiles.userId, schema.users.id))
        .leftJoin(schema.schools, eq(schema.studentProfiles.schoolId, schema.schools.id))
        .leftJoin(schema.faculties, eq(schema.studentProfiles.facultyId, schema.faculties.id))
        .leftJoin(schema.majors, eq(schema.studentProfiles.majorId, schema.majors.id))
        .where(eq(schema.studentProfiles.id, studentId))
        .limit(1);
    if (!header) throw new AppError("NOT_FOUND", "Không tìm thấy hồ sơ sinh viên");

    const [skills, projects, cvs] = await Promise.all([
        listSkillsForStudent(studentId),
        listProjectsForStudent(studentId),
        listCvsForStudent(studentId),
    ]);

    const completenessBreakdown = computeCompletenessBreakdown({
        headline: header.headline,
        bio: header.bio,
        phone: header.phone,
        studentCode: header.studentCode,
        facultyId: header.facultyId,
        majorId: header.majorId,
        yearOfStudy: header.yearOfStudy,
        goal: header.goal,
        skillsCount: skills.length,
        projectsCount: projects.length,
        cvsCount: cvs.length,
        githubUrl: header.githubUrl,
    });

    return { ...header, skills, projects, cvs, completenessBreakdown };
}

/** Cập nhật thông tin hồ sơ học tập, mục tiêu, điều kiện làm việc, GitHub; cập nhật completeness và contentHash. */
export async function updateProfile(actor: Actor, input: UpdateProfileInput) {
    assertStudentRole(actor);
    const parsed = updateProfileSchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Dữ liệu hồ sơ không hợp lệ", zodFields(parsed.error));
    }
    const data = parsed.data;
    const now = new Date();
    const ensured = actor.studentId ? null : await ensureStudentProfile(actor.id);
    const studentId = actor.studentId ?? ensured!.id;

    try {
        const result = await withTx(async (tx, after) => {
            const profile = await lockById(tx, schema.studentProfiles, studentId);
            if (!profile) throw new AppError("NOT_FOUND", "Không tìm thấy hồ sơ sinh viên");

            if (data.name !== undefined) {
                await tx
                    .update(schema.users)
                    .set({ name: data.name, updatedAt: now })
                    .where(eq(schema.users.id, actor.id));
            }

            const patch: Partial<typeof schema.studentProfiles.$inferInsert> = { updatedAt: now };
            if (data.schoolId !== undefined) patch.schoolId = data.schoolId;
            if (data.facultyId !== undefined) patch.facultyId = data.facultyId;
            if (data.majorId !== undefined) patch.majorId = data.majorId;
            if (data.studentCode !== undefined) patch.studentCode = data.studentCode;
            if (data.yearOfStudy !== undefined) patch.yearOfStudy = data.yearOfStudy;
            if (data.gpa !== undefined) patch.gpa = data.gpa === null ? null : data.gpa.toFixed(2);
            if (data.phone !== undefined) patch.phone = data.phone;
            if (data.headline !== undefined) patch.headline = data.headline;
            if (data.bio !== undefined) patch.bio = data.bio;
            if (data.goal !== undefined) patch.goal = data.goal;
            if (data.hoursPerWeek !== undefined) patch.hoursPerWeek = data.hoursPerWeek;
            if (data.preferredLocation !== undefined) patch.preferredLocation = data.preferredLocation;
            if (data.openToRemote !== undefined) patch.openToRemote = data.openToRemote;
            if (data.githubUrl !== undefined) patch.githubUrl = data.githubUrl;
            if (data.linkedinUrl !== undefined) patch.linkedinUrl = data.linkedinUrl;

            await tx.update(schema.studentProfiles).set(patch).where(eq(schema.studentProfiles.id, studentId));

            const { completeness, contentHash } = await syncCompletenessAndHash(tx, after, studentId, now);
            await audit(tx, {
                actorId: actor.id,
                action: "student.update_profile",
                entityType: "student_profile",
                entityId: studentId,
                after: { completeness, contentHash },
                requestId: actor.requestId,
            });
            return { completeness, contentHash };
        });

        log.info({ studentId, completeness: result.completeness }, "student profile updated");
        return getMyProfile({ ...actor, studentId });
    } catch (err) {
        if (isPgCode(err, "23505")) {
            throw new AppError("CONFLICT", "Mã sinh viên đã được tài khoản khác sử dụng", { studentCode: "Mã sinh viên đã tồn tại" });
        }
        if (isPgCode(err, "23503")) {
            throw new AppError("VALIDATION", "Trường, khoa hoặc ngành không tồn tại");
        }
        throw err;
    }
}

async function listSkillsForStudent(studentId: string) {
    return db
        .select({
            id: schema.studentSkills.id,
            skillId: schema.studentSkills.skillId,
            name: schema.skills.name,
            slug: schema.skills.slug,
            category: schema.skills.category,
            level: schema.studentSkills.level,
            evidenceUrl: schema.studentSkills.evidenceUrl,
        })
        .from(schema.studentSkills)
        .innerJoin(schema.skills, eq(schema.studentSkills.skillId, schema.skills.id))
        .where(eq(schema.studentSkills.studentId, studentId))
        .orderBy(asc(schema.skills.name));
}

export async function listSkills(actor: Actor) {
    const studentId = requireStudentId(actor);
    return listSkillsForStudent(studentId);
}

/** Thêm hoặc cập nhật kỹ năng (mức 1-5, evidenceUrl https). */
export async function upsertSkill(actor: Actor, input: UpsertSkillInput) {
    const studentId = requireStudentId(actor);
    const parsed = upsertSkillSchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Dữ liệu kỹ năng không hợp lệ", zodFields(parsed.error));
    }
    const { skillId, level, evidenceUrl } = parsed.data;
    const now = new Date();

    const skillRow = await withTx(async (tx, after) => {
        const profile = await lockById(tx, schema.studentProfiles, studentId);
        if (!profile) throw new AppError("NOT_FOUND", "Không tìm thấy hồ sơ sinh viên");

        const [skill] = await tx.select({ id: schema.skills.id }).from(schema.skills).where(eq(schema.skills.id, skillId)).limit(1);
        if (!skill) throw new AppError("NOT_FOUND", "Không tìm thấy kỹ năng trong danh mục");

        const [upserted] = await tx
            .insert(schema.studentSkills)
            .values({
                id: newId(),
                studentId,
                skillId,
                level,
                evidenceUrl: evidenceUrl ?? null,
                createdAt: now,
                updatedAt: now,
            })
            .onConflictDoUpdate({
                target: [schema.studentSkills.studentId, schema.studentSkills.skillId],
                set: { level, evidenceUrl: evidenceUrl ?? null, updatedAt: now },
            })
            .returning();

        await syncCompletenessAndHash(tx, after, studentId, now);
        await audit(tx, {
            actorId: actor.id,
            action: "student.upsert_skill",
            entityType: "student_skill",
            entityId: upserted!.id,
            after: { skillId, level },
            requestId: actor.requestId,
        });
        return upserted!;
    });

    return skillRow;
}

export async function updateSkill(actor: Actor, id: string, input: UpdateSkillInput) {
    const studentId = requireStudentId(actor);
    assertUuidOrNotFound(id, "Không tìm thấy kỹ năng");
    const parsed = updateSkillSchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Dữ liệu kỹ năng không hợp lệ", zodFields(parsed.error));
    }
    const now = new Date();

    return withTx(async (tx, after) => {
        await lockById(tx, schema.studentProfiles, studentId);
        const [existing] = await tx
            .select()
            .from(schema.studentSkills)
            .where(eq(schema.studentSkills.id, id))
            .limit(1);
        if (!existing) throw new AppError("NOT_FOUND", "Không tìm thấy kỹ năng");
        assertStudentOwnership(existing.studentId, studentId, "Không tìm thấy kỹ năng");

        const [updated] = await tx
            .update(schema.studentSkills)
            .set({
                ...(parsed.data.level !== undefined ? { level: parsed.data.level } : {}),
                ...(parsed.data.evidenceUrl !== undefined ? { evidenceUrl: parsed.data.evidenceUrl } : {}),
                updatedAt: now,
            })
            .where(eq(schema.studentSkills.id, id))
            .returning();

        await syncCompletenessAndHash(tx, after, studentId, now);
        await audit(tx, {
            actorId: actor.id,
            action: "student.update_skill",
            entityType: "student_skill",
            entityId: id,
            after: parsed.data as Record<string, unknown>,
            requestId: actor.requestId,
        });
        return updated!;
    });
}

export async function deleteSkill(actor: Actor, id: string): Promise<{ deleted: true }> {
    const studentId = requireStudentId(actor);
    assertUuidOrNotFound(id, "Không tìm thấy kỹ năng");
    const now = new Date();

    await withTx(async (tx, after) => {
        await lockById(tx, schema.studentProfiles, studentId);
        const [deleted] = await tx
            .delete(schema.studentSkills)
            .where(and(eq(schema.studentSkills.id, id), eq(schema.studentSkills.studentId, studentId)))
            .returning({ id: schema.studentSkills.id });
        if (!deleted) throw new AppError("NOT_FOUND", "Không tìm thấy kỹ năng");

        await syncCompletenessAndHash(tx, after, studentId, now);
        await audit(tx, {
            actorId: actor.id,
            action: "student.delete_skill",
            entityType: "student_skill",
            entityId: id,
            requestId: actor.requestId,
        });
    });

    return { deleted: true };
}

async function listProjectsForStudent(studentId: string) {
    return db
        .select()
        .from(schema.studentProjects)
        .where(eq(schema.studentProjects.studentId, studentId))
        .orderBy(desc(schema.studentProjects.createdAt));
}

export async function listProjects(actor: Actor) {
    const studentId = requireStudentId(actor);
    return listProjectsForStudent(studentId);
}

export async function createProject(actor: Actor, input: ProjectCreateInput) {
    const studentId = requireStudentId(actor);
    const parsed = projectCreateSchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Dữ liệu dự án không hợp lệ", zodFields(parsed.error));
    }
    const d = parsed.data;
    const now = new Date();

    return withTx(async (tx, after) => {
        await lockById(tx, schema.studentProfiles, studentId);
        const validSkillIds = await ensureValidSkillIds(tx, d.skillIds);
        const projectId = newId();
        const [created] = await tx
            .insert(schema.studentProjects)
            .values({
                id: projectId,
                studentId,
                kind: d.kind,
                title: d.title,
                description: d.description,
                url: d.url ?? null,
                issuer: d.issuer ?? null,
                skillIds: validSkillIds,
                startedAt: d.startedAt ?? null,
                endedAt: d.endedAt ?? null,
                createdAt: now,
                updatedAt: now,
            })
            .returning();

        await syncCompletenessAndHash(tx, after, studentId, now);
        await audit(tx, {
            actorId: actor.id,
            action: "student.create_project",
            entityType: "student_project",
            entityId: projectId,
            after: { kind: d.kind, title: d.title },
            requestId: actor.requestId,
        });
        return created!;
    });
}

export async function updateProject(actor: Actor, id: string, input: ProjectUpdateInput) {
    const studentId = requireStudentId(actor);
    assertUuidOrNotFound(id, "Không tìm thấy dự án");
    const parsed = projectUpdateSchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Dữ liệu dự án không hợp lệ", zodFields(parsed.error));
    }
    const d = parsed.data;
    const now = new Date();

    return withTx(async (tx, after) => {
        await lockById(tx, schema.studentProfiles, studentId);
        const [existing] = await tx
            .select()
            .from(schema.studentProjects)
            .where(eq(schema.studentProjects.id, id))
            .limit(1);
        if (!existing) throw new AppError("NOT_FOUND", "Không tìm thấy dự án");
        assertStudentOwnership(existing.studentId, studentId, "Không tìm thấy dự án");

        const validSkillIds = d.skillIds !== undefined ? await ensureValidSkillIds(tx, d.skillIds) : undefined;
        const [updated] = await tx
            .update(schema.studentProjects)
            .set({
                ...(d.kind !== undefined ? { kind: d.kind } : {}),
                ...(d.title !== undefined ? { title: d.title } : {}),
                ...(d.description !== undefined ? { description: d.description } : {}),
                ...(d.url !== undefined ? { url: d.url } : {}),
                ...(d.issuer !== undefined ? { issuer: d.issuer } : {}),
                ...(validSkillIds !== undefined ? { skillIds: validSkillIds } : {}),
                ...(d.startedAt !== undefined ? { startedAt: d.startedAt } : {}),
                ...(d.endedAt !== undefined ? { endedAt: d.endedAt } : {}),
                updatedAt: now,
            })
            .where(eq(schema.studentProjects.id, id))
            .returning();

        await syncCompletenessAndHash(tx, after, studentId, now);
        await audit(tx, {
            actorId: actor.id,
            action: "student.update_project",
            entityType: "student_project",
            entityId: id,
            after: { title: updated!.title },
            requestId: actor.requestId,
        });
        return updated!;
    });
}

export async function deleteProject(actor: Actor, id: string): Promise<{ deleted: true }> {
    const studentId = requireStudentId(actor);
    assertUuidOrNotFound(id, "Không tìm thấy dự án");
    const now = new Date();

    await withTx(async (tx, after) => {
        await lockById(tx, schema.studentProfiles, studentId);
        const [deleted] = await tx
            .delete(schema.studentProjects)
            .where(and(eq(schema.studentProjects.id, id), eq(schema.studentProjects.studentId, studentId)))
            .returning({ id: schema.studentProjects.id });
        if (!deleted) throw new AppError("NOT_FOUND", "Không tìm thấy dự án");

        await syncCompletenessAndHash(tx, after, studentId, now);
        await audit(tx, {
            actorId: actor.id,
            action: "student.delete_project",
            entityType: "student_project",
            entityId: id,
            requestId: actor.requestId,
        });
    });

    return { deleted: true };
}

async function listCvsForStudent(studentId: string) {
    return db
        .select({
            id: schema.studentCvs.id,
            label: schema.studentCvs.label,
            fileName: schema.studentCvs.fileName,
            mime: schema.studentCvs.mime,
            size: schema.studentCvs.size,
            isDefault: schema.studentCvs.isDefault,
            createdAt: schema.studentCvs.createdAt,
        })
        .from(schema.studentCvs)
        .where(eq(schema.studentCvs.studentId, studentId))
        .orderBy(desc(schema.studentCvs.isDefault), desc(schema.studentCvs.createdAt));
}

export async function listCvs(actor: Actor) {
    const studentId = requireStudentId(actor);
    return listCvsForStudent(studentId);
}

export async function createCv(actor: Actor, file: Buffer, originalName: string, label?: string) {
    requireStudentId(actor);
    return saveUpload(actor, { kind: "cv", file, originalName, label });
}

export async function updateCv(actor: Actor, id: string, input: CvUpdateInput) {
    const studentId = requireStudentId(actor);
    assertUuidOrNotFound(id, "Không tìm thấy CV");
    const parsed = cvUpdateSchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Dữ liệu CV không hợp lệ", zodFields(parsed.error));
    }
    const now = new Date();

    return withTx(async (tx) => {
        await lockById(tx, schema.studentProfiles, studentId);
        const [cv] = await tx.select().from(schema.studentCvs).where(eq(schema.studentCvs.id, id)).limit(1);
        if (!cv) throw new AppError("NOT_FOUND", "Không tìm thấy CV");
        assertStudentOwnership(cv.studentId, studentId, "Không tìm thấy CV");

        if (parsed.data.isDefault === true) {
            await tx
                .update(schema.studentCvs)
                .set({ isDefault: false, updatedAt: now })
                .where(and(eq(schema.studentCvs.studentId, studentId), ne(schema.studentCvs.id, id)));
        }

        const [updated] = await tx
            .update(schema.studentCvs)
            .set({
                ...(parsed.data.label !== undefined ? { label: parsed.data.label } : {}),
                ...(parsed.data.isDefault !== undefined ? { isDefault: parsed.data.isDefault } : {}),
                updatedAt: now,
            })
            .where(eq(schema.studentCvs.id, id))
            .returning({
                id: schema.studentCvs.id,
                label: schema.studentCvs.label,
                fileName: schema.studentCvs.fileName,
                mime: schema.studentCvs.mime,
                size: schema.studentCvs.size,
                isDefault: schema.studentCvs.isDefault,
                createdAt: schema.studentCvs.createdAt,
            });
        await audit(tx, {
            actorId: actor.id,
            action: "student.update_cv",
            entityType: "student_cv",
            entityId: id,
            after: parsed.data as Record<string, unknown>,
            requestId: actor.requestId,
        });
        return updated!;
    });
}

export async function deleteCv(actor: Actor, id: string): Promise<{ deleted: true }> {
    const studentId = requireStudentId(actor);
    assertUuidOrNotFound(id, "Không tìm thấy CV");
    const now = new Date();

    await withTx(async (tx, after) => {
        await lockById(tx, schema.studentProfiles, studentId);
        const [deleted] = await tx
            .delete(schema.studentCvs)
            .where(and(eq(schema.studentCvs.id, id), eq(schema.studentCvs.studentId, studentId)))
            .returning({
                id: schema.studentCvs.id,
                fileKey: schema.studentCvs.fileKey,
                isDefault: schema.studentCvs.isDefault,
            });
        if (!deleted) throw new AppError("NOT_FOUND", "Không tìm thấy CV");

        if (deleted.isDefault) {
            const [nextDefault] = await tx
                .select({ id: schema.studentCvs.id })
                .from(schema.studentCvs)
                .where(eq(schema.studentCvs.studentId, studentId))
                .orderBy(desc(schema.studentCvs.createdAt))
                .limit(1);
            if (nextDefault) {
                await tx
                    .update(schema.studentCvs)
                    .set({ isDefault: true, updatedAt: now })
                    .where(eq(schema.studentCvs.id, nextDefault.id));
            }
        }

        await syncCompletenessAndHash(tx, after, studentId, now);
        await audit(tx, {
            actorId: actor.id,
            action: "student.delete_cv",
            entityType: "student_cv",
            entityId: id,
            requestId: actor.requestId,
        });
        const storage = getStorage();
        after.push(() => storage.delete(deleted.fileKey));
    });

    return { deleted: true };
}

/** Xem trước hồ sơ đúng như doanh nghiệp thấy khi sinh viên ứng tuyển (không lộ email/SĐT). */
export async function previewAsCompany(actor: Actor) {
    const studentId = requireStudentId(actor);
    const [snapshot, profileFlags, cvs] = await Promise.all([
        buildProfileSnapshot(db, studentId),
        db
            .select({
                shareResultsEnabled: schema.studentProfiles.shareResultsEnabled,
                aiScoreVisible: schema.studentProfiles.aiScoreVisible,
            })
            .from(schema.studentProfiles)
            .where(eq(schema.studentProfiles.id, studentId))
            .limit(1),
        listCvsForStudent(studentId),
    ]);

    const flags = profileFlags[0];
    let previousResultsSummary: { count: number; averageScore: number | null } | null = null;
    if (flags?.shareResultsEnabled) {
        const [agg] = await db
            .select({
                count: sql<number>`count(*)::int`,
                avg: sql<number | null>`round(avg(${schema.results.total})::numeric, 2)::float`,
            })
            .from(schema.results)
            .innerJoin(schema.applications, eq(schema.results.applicationId, schema.applications.id))
            .where(and(eq(schema.applications.studentId, studentId), isNotNull(schema.results.publishedAt)));
        previousResultsSummary = { count: agg?.count ?? 0, averageScore: agg?.avg ?? null };
    }

    return {
        ...snapshot,
        cvs: cvs.map((c) => ({ id: c.id, label: c.label, fileName: c.fileName, isDefault: c.isDefault })),
        aiScoreVisible: flags?.aiScoreVisible ?? true,
        shareResultsEnabled: flags?.shareResultsEnabled ?? false,
        previousResultsSummary,
    };
}

/** Cập nhật tùy chọn chia sẻ kết quả và hiển thị điểm AI; ghi bảng consents với termsVersion. */
export async function updateSettings(actor: Actor, input: StudentSettingsInput) {
    const studentId = requireStudentId(actor);
    const parsed = studentSettingsSchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Cài đặt không hợp lệ", zodFields(parsed.error));
    }
    const data = parsed.data;
    const termsVersion = data.termsVersion ?? (await getSetting("terms.version"));
    const now = new Date();

    return withTx(async (tx) => {
        const profile = await lockById(tx, schema.studentProfiles, studentId);
        if (!profile) throw new AppError("NOT_FOUND", "Không tìm thấy hồ sơ sinh viên");

        const patch: Partial<typeof schema.studentProfiles.$inferInsert> = { updatedAt: now };
        const consentRows: Array<typeof schema.consents.$inferInsert> = [];

        if (data.shareResultsEnabled !== undefined) {
            patch.shareResultsEnabled = data.shareResultsEnabled;
            consentRows.push({
                id: newId(),
                userId: actor.id,
                applicationId: null,
                type: "SHARE_PREVIOUS_RESULTS",
                granted: data.shareResultsEnabled,
                termsVersion,
                grantedAt: now,
            });
        }
        if (data.aiScoreVisible !== undefined) {
            patch.aiScoreVisible = data.aiScoreVisible;
            consentRows.push({
                id: newId(),
                userId: actor.id,
                applicationId: null,
                type: "AI_SCORE_VISIBLE",
                granted: data.aiScoreVisible,
                termsVersion,
                grantedAt: now,
            });
        }

        const [updated] = await tx
            .update(schema.studentProfiles)
            .set(patch)
            .where(eq(schema.studentProfiles.id, studentId))
            .returning({
                shareResultsEnabled: schema.studentProfiles.shareResultsEnabled,
                aiScoreVisible: schema.studentProfiles.aiScoreVisible,
            });

        if (consentRows.length > 0) {
            await tx.insert(schema.consents).values(consentRows);
        }

        await audit(tx, {
            actorId: actor.id,
            action: "student.update_settings",
            entityType: "student_profile",
            entityId: studentId,
            after: {
                shareResultsEnabled: updated!.shareResultsEnabled,
                aiScoreVisible: updated!.aiScoreVisible,
                termsVersion,
            },
            requestId: actor.requestId,
        });

        return { ...updated!, termsVersion };
    });
}
