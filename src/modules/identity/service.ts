import { asc, eq, inArray } from "drizzle-orm";
import type { ZodError } from "zod";
import { auth } from "@/lib/auth";
import { db, schema, type DbOrTx, type Tx } from "@/lib/db";
import { newId } from "@/lib/ids";
import { moduleLogger } from "@/lib/logger";
import type { Actor } from "@/lib/session";
import { getStorage } from "@/lib/storage";
import { AppError } from "../common/errors";
import { audit, lockById, withTx } from "../common/tx";
import { registerSchema, type RegisterInput } from "./dto";
import { registerContext } from "./register-context";

const log = moduleLogger("identity");
const uuidCheck = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

function zodFields(err: ZodError): Record<string, string> {
    const out: Record<string, string> = {};
    for (const i of err.issues) out[i.path.join(".") || "_"] ??= i.message;
    return out;
}

function makeSlug(raw: string): string {
    const base = raw
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "d")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60);
    return `${base || "company"}-${newId().slice(-6)}`;
}

function mapAuthError(err: unknown): never {
    const e = err as { statusCode?: number; body?: { code?: string; message?: string }; message?: string };
    const code = e?.body?.code ?? "";
    if (e?.statusCode === 422 || code.includes("USER_ALREADY_EXISTS")) {
        throw new AppError("CONFLICT", "Email đã được đăng ký");
    }
    if (e?.statusCode === 400 || code.includes("PASSWORD") || code.includes("EMAIL")) {
        throw new AppError("VALIDATION", e?.body?.message ?? "Dữ liệu đăng ký không hợp lệ");
    }
    throw err;
}

async function provisionRoleRecords(
    tx: Tx,
    params: { userId: string; role: "STUDENT" | "COMPANY"; companyName?: string },
): Promise<{ studentId?: string; companyId?: string }> {
    const { userId, role, companyName } = params;
    if (role === "STUDENT") {
        await tx
            .insert(schema.studentProfiles)
            .values({ id: newId(), userId, completeness: 0 })
            .onConflictDoNothing();
        const [profile] = await tx
            .select({ id: schema.studentProfiles.id })
            .from(schema.studentProfiles)
            .where(eq(schema.studentProfiles.userId, userId))
            .limit(1);
        await audit(tx, {
            actorId: userId,
            action: "identity.register",
            entityType: "user",
            entityId: userId,
            after: { role, studentProfileId: profile?.id ?? null },
        });
        return { studentId: profile?.id };
    }

    const companyId = newId();
    const slug = makeSlug(companyName ?? "company");
    await tx.insert(schema.companies).values({
        id: companyId,
        name: companyName!.trim(),
        slug,
        status: "PENDING",
    });
    await tx.insert(schema.companyMembers).values({
        id: newId(),
        companyId,
        userId,
        role: "OWNER",
    });
    await audit(tx, {
        actorId: userId,
        action: "identity.register",
        entityType: "user",
        entityId: userId,
        after: { role, companyId, slug },
    });
    return { companyId };
}

/**
 * Đăng ký tài khoản công khai (chỉ STUDENT hoặc COMPANY; chặn SCHOOL).
 * Tạo user qua Better Auth trong registerContext rồi khởi tạo hồ sơ sinh viên hoặc công ty PENDING + OWNER.
 */
export async function registerUser(input: RegisterInput) {
    const parsed = registerSchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Thông tin đăng ký không hợp lệ", zodFields(parsed.error));
    }
    const { name, password, role, companyName } = parsed.data;
    const email = parsed.data.email.toLowerCase();

    const [existing] = await db
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.email, email))
        .limit(1);
    if (existing) {
        throw new AppError("CONFLICT", "Email đã được đăng ký");
    }

    let createdUser: { id: string; name: string; email: string };
    try {
        const res = await registerContext.run({ role }, () =>
            auth.api.signUpEmail({ body: { name, email, password } }),
        );
        createdUser = res.user;
    } catch (err) {
        mapAuthError(err);
    }

    try {
        const extra = await withTx(async (tx) => {
            const userRow = await lockById(tx, schema.users, createdUser.id);
            if (!userRow) {
                throw new AppError("CONFLICT", "Email đã được đăng ký");
            }
            return provisionRoleRecords(tx, { userId: userRow.id, role, companyName });
        });
        log.info({ userId: createdUser.id, role }, "user registered");
        return {
            user: { id: createdUser.id, name: createdUser.name, email: createdUser.email, role },
            ...extra,
        };
    } catch (err) {
        if (!(err instanceof AppError && err.code === "CONFLICT")) {
            await db.delete(schema.users).where(eq(schema.users.id, createdUser.id)).catch(() => undefined);
        }
        throw err;
    }
}

/** Đảm bảo tài khoản STUDENT đã có dòng student_profiles; tạo mới nếu chưa có. */
export async function ensureStudentProfile(userId: string, dbOrTx: DbOrTx = db) {
    if (!uuidCheck(userId)) {
        throw new AppError("NOT_FOUND", "Không tìm thấy người dùng");
    }
    const [user] = await dbOrTx
        .select({ id: schema.users.id, role: schema.users.role })
        .from(schema.users)
        .where(eq(schema.users.id, userId))
        .limit(1);
    if (!user) throw new AppError("NOT_FOUND", "Không tìm thấy người dùng");
    if (user.role !== "STUDENT") {
        throw new AppError("FORBIDDEN", "Chỉ tài khoản sinh viên mới có hồ sơ sinh viên");
    }

    const [existing] = await dbOrTx
        .select()
        .from(schema.studentProfiles)
        .where(eq(schema.studentProfiles.userId, userId))
        .limit(1);
    if (existing) return existing;

    await dbOrTx
        .insert(schema.studentProfiles)
        .values({ id: newId(), userId, completeness: 0 })
        .onConflictDoNothing();
    const [created] = await dbOrTx
        .select()
        .from(schema.studentProfiles)
        .where(eq(schema.studentProfiles.userId, userId))
        .limit(1);
    return created!;
}

/** Đọc cài đặt tài khoản và quyền riêng tư của người dùng hiện tại. */
export async function getAccountSettings(actor: Actor) {
    const [user] = await db
        .select({
            id: schema.users.id,
            name: schema.users.name,
            email: schema.users.email,
            role: schema.users.role,
            status: schema.users.status,
            emailVerified: schema.users.emailVerified,
            lastLoginAt: schema.users.lastLoginAt,
            createdAt: schema.users.createdAt,
        })
        .from(schema.users)
        .where(eq(schema.users.id, actor.id))
        .limit(1);
    if (!user) throw new AppError("NOT_FOUND", "Không tìm thấy tài khoản");

    const [notificationPreferences, studentRow, memberships] = await Promise.all([
        db
            .select({
                type: schema.notificationPreferences.type,
                email: schema.notificationPreferences.email,
                inApp: schema.notificationPreferences.inApp,
            })
            .from(schema.notificationPreferences)
            .where(eq(schema.notificationPreferences.userId, actor.id)),
        user.role === "STUDENT"
            ? db
                  .select({
                      shareResultsEnabled: schema.studentProfiles.shareResultsEnabled,
                      aiScoreVisible: schema.studentProfiles.aiScoreVisible,
                  })
                  .from(schema.studentProfiles)
                  .where(eq(schema.studentProfiles.userId, actor.id))
                  .limit(1)
            : Promise.resolve([]),
        user.role === "COMPANY"
            ? db
                  .select({
                      companyId: schema.companyMembers.companyId,
                      companyName: schema.companies.name,
                      role: schema.companyMembers.role,
                  })
                  .from(schema.companyMembers)
                  .innerJoin(schema.companies, eq(schema.companyMembers.companyId, schema.companies.id))
                  .where(eq(schema.companyMembers.userId, actor.id))
            : Promise.resolve([]),
    ]);

    return {
        user,
        notificationPreferences,
        privacy: studentRow[0] ?? null,
        memberships,
    };
}

/** Xuất toàn bộ dữ liệu cá nhân của chính người dùng dưới dạng JSON (không gồm mật khẩu/token). */
export async function exportMyData(actor: Actor) {
    const [user] = await db
        .select({
            id: schema.users.id,
            name: schema.users.name,
            email: schema.users.email,
            role: schema.users.role,
            status: schema.users.status,
            emailVerified: schema.users.emailVerified,
            lastLoginAt: schema.users.lastLoginAt,
            createdAt: schema.users.createdAt,
        })
        .from(schema.users)
        .where(eq(schema.users.id, actor.id))
        .limit(1);
    if (!user) throw new AppError("NOT_FOUND", "Không tìm thấy tài khoản");

    const [consents, notifications, notificationPreferences, bookmarks] = await Promise.all([
        db
            .select({
                id: schema.consents.id,
                applicationId: schema.consents.applicationId,
                type: schema.consents.type,
                granted: schema.consents.granted,
                termsVersion: schema.consents.termsVersion,
                grantedAt: schema.consents.grantedAt,
            })
            .from(schema.consents)
            .where(eq(schema.consents.userId, actor.id)),
        db
            .select({
                id: schema.notifications.id,
                type: schema.notifications.type,
                title: schema.notifications.title,
                body: schema.notifications.body,
                readAt: schema.notifications.readAt,
                createdAt: schema.notifications.createdAt,
            })
            .from(schema.notifications)
            .where(eq(schema.notifications.userId, actor.id)),
        db
            .select({
                type: schema.notificationPreferences.type,
                email: schema.notificationPreferences.email,
                inApp: schema.notificationPreferences.inApp,
            })
            .from(schema.notificationPreferences)
            .where(eq(schema.notificationPreferences.userId, actor.id)),
        db
            .select({
                challengeId: schema.bookmarks.challengeId,
                createdAt: schema.bookmarks.createdAt,
            })
            .from(schema.bookmarks)
            .where(eq(schema.bookmarks.userId, actor.id)),
    ]);

    let studentData: Record<string, unknown> | null = null;
    if (user.role === "STUDENT") {
        const [profile] = await db
            .select()
            .from(schema.studentProfiles)
            .where(eq(schema.studentProfiles.userId, actor.id))
            .limit(1);
        if (profile) {
            const [skills, projects, cvs, applications] = await Promise.all([
                db
                    .select({
                        id: schema.studentSkills.id,
                        skillId: schema.studentSkills.skillId,
                        skillName: schema.skills.name,
                        level: schema.studentSkills.level,
                        evidenceUrl: schema.studentSkills.evidenceUrl,
                    })
                    .from(schema.studentSkills)
                    .innerJoin(schema.skills, eq(schema.studentSkills.skillId, schema.skills.id))
                    .where(eq(schema.studentSkills.studentId, profile.id)),
                db.select().from(schema.studentProjects).where(eq(schema.studentProjects.studentId, profile.id)),
                db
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
                    .where(eq(schema.studentCvs.studentId, profile.id)),
                db
                    .select({
                        id: schema.applications.id,
                        challengeId: schema.applications.challengeId,
                        status: schema.applications.status,
                        motivation: schema.applications.motivation,
                        retainConsent: schema.applications.retainConsent,
                        appliedAt: schema.applications.appliedAt,
                        shortlistedAt: schema.applications.shortlistedAt,
                        submittedAt: schema.applications.submittedAt,
                        decidedAt: schema.applications.decidedAt,
                        statusReason: schema.applications.statusReason,
                    })
                    .from(schema.applications)
                    .where(eq(schema.applications.studentId, profile.id))
                    .orderBy(asc(schema.applications.appliedAt)),
            ]);
            studentData = { profile, skills, projects, cvs, applications };
        }
    }

    await withTx(async (tx) => {
        await audit(tx, {
            actorId: actor.id,
            action: "identity.export_my_data",
            entityType: "user",
            entityId: actor.id,
            requestId: actor.requestId,
        });
    });

    return {
        exportedAt: new Date().toISOString(),
        user,
        consents,
        notifications,
        notificationPreferences,
        bookmarks,
        student: studentData,
    };
}

/**
 * Xóa dữ liệu cá nhân của chính mình: anonymize tài khoản users, xóa sessions/accounts/hồ sơ/CV/kỹ năng;
 * giữ nguyên audit_logs (immutable).
 */
export async function deleteMyData(actor: Actor): Promise<{ deleted: true }> {
    await withTx(async (tx, after) => {
        const user = await lockById(tx, schema.users, actor.id);
        if (!user) throw new AppError("NOT_FOUND", "Không tìm thấy tài khoản");

        const fileKeysToDelete: string[] = [];
        const [profile] = await tx
            .select({ id: schema.studentProfiles.id })
            .from(schema.studentProfiles)
            .where(eq(schema.studentProfiles.userId, actor.id))
            .for("update")
            .limit(1);

        if (profile) {
            const [cvs, apps] = await Promise.all([
                tx
                    .select({ fileKey: schema.studentCvs.fileKey })
                    .from(schema.studentCvs)
                    .where(eq(schema.studentCvs.studentId, profile.id)),
                tx
                    .select({ id: schema.applications.id, cvCopyKey: schema.applications.cvCopyKey })
                    .from(schema.applications)
                    .where(eq(schema.applications.studentId, profile.id)),
            ]);
            for (const cv of cvs) fileKeysToDelete.push(cv.fileKey);
            for (const app of apps) {
                if (app.cvCopyKey) fileKeysToDelete.push(app.cvCopyKey);
            }
            if (apps.length > 0) {
                const subs = await tx
                    .select({ id: schema.submissions.id })
                    .from(schema.submissions)
                    .where(inArray(schema.submissions.applicationId, apps.map((a) => a.id)));
                if (subs.length > 0) {
                    const subFiles = await tx
                        .select({ fileKey: schema.submissionFiles.fileKey })
                        .from(schema.submissionFiles)
                        .where(inArray(schema.submissionFiles.submissionId, subs.map((s) => s.id)));
                    for (const sf of subFiles) fileKeysToDelete.push(sf.fileKey);
                }
            }

            await tx.delete(schema.studentCvs).where(eq(schema.studentCvs.studentId, profile.id));
            await tx.delete(schema.studentSkills).where(eq(schema.studentSkills.studentId, profile.id));
            await tx.delete(schema.studentProjects).where(eq(schema.studentProjects.studentId, profile.id));
            await tx.delete(schema.profileEmbeddings).where(eq(schema.profileEmbeddings.studentId, profile.id));
            await tx.delete(schema.matchScores).where(eq(schema.matchScores.studentId, profile.id));
            await tx.delete(schema.matchFeedback).where(eq(schema.matchFeedback.studentId, profile.id));
            await tx.delete(schema.studentProfiles).where(eq(schema.studentProfiles.id, profile.id));
        }

        await tx.delete(schema.consents).where(eq(schema.consents.userId, actor.id));
        await tx.delete(schema.bookmarks).where(eq(schema.bookmarks.userId, actor.id));
        await tx.delete(schema.notifications).where(eq(schema.notifications.userId, actor.id));
        await tx.delete(schema.notificationPreferences).where(eq(schema.notificationPreferences.userId, actor.id));
        await tx.delete(schema.violationReports).where(eq(schema.violationReports.reporterId, actor.id));
        await tx.delete(schema.exportJobs).where(eq(schema.exportJobs.userId, actor.id));
        await tx.delete(schema.verifications).where(eq(schema.verifications.identifier, user.email));
        await tx.delete(schema.sessions).where(eq(schema.sessions.userId, actor.id));
        await tx.delete(schema.accounts).where(eq(schema.accounts.userId, actor.id));

        await tx
            .update(schema.users)
            .set({
                name: "Người dùng đã xóa",
                email: `deleted-${actor.id}@deleted.local`,
                image: null,
                emailVerified: false,
                status: "LOCKED",
                updatedAt: new Date(),
            })
            .where(eq(schema.users.id, actor.id));

        await audit(tx, {
            actorId: actor.id,
            action: "identity.delete_my_data",
            entityType: "user",
            entityId: actor.id,
            requestId: actor.requestId,
        });

        if (fileKeysToDelete.length > 0) {
            const storage = getStorage();
            for (const key of fileKeysToDelete) {
                after.push(() => storage.delete(key));
            }
        }
    });

    log.info({ userId: actor.id }, "personal data deleted and user anonymized");
    return { deleted: true };
}
