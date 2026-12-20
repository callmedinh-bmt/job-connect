import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { newId } from "@/lib/ids";
import { moduleLogger } from "@/lib/logger";
import { rateLimit } from "@/lib/redis";
import type { Actor } from "@/lib/session";
import { getStorage } from "@/lib/storage";
import { AppError } from "../common/errors";
import { audit, lockById, withTx } from "../common/tx";
import { computeCompleteness } from "../student/completeness";
import { authorizeDownload, authorizeUpload, type DownloadKind, type UploadKind } from "./policy";
import { validateUploadFile } from "./upload";

const log = moduleLogger("files");
const SIGNED_URL_TTL_SECONDS = 300;
const UPLOAD_RATE_LIMIT = 20;
const UPLOAD_WINDOW_SECONDS = 60;

export interface SaveUploadInput {
    kind: UploadKind;
    parentId?: string;
    file: Buffer;
    originalName: string;
    declaredMime?: string;
    label?: string;
    submissionFileKind?: "REPORT" | "SOURCE" | "OTHER";
}

function folderForKind(kind: UploadKind): string {
    if (kind === "cv") return "cvs";
    if (kind === "challenge-attachment") return "challenges";
    if (kind === "submission") return "submissions";
    return "licenses";
}

async function persistCvUpload(
    actor: Actor,
    studentId: string,
    fileKey: string,
    fileName: string,
    mime: string,
    size: number,
    label?: string,
) {
    return withTx(async (tx) => {
        const profile = await lockById(tx, schema.studentProfiles, studentId);
        if (!profile) throw new AppError("NOT_FOUND", "Không tìm thấy hồ sơ sinh viên");

        const [cvStats] = await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(schema.studentCvs)
            .where(eq(schema.studentCvs.studentId, studentId));
        const isDefault = (cvStats?.count ?? 0) === 0;
        const cvId = newId();
        const cvLabel = label?.trim() ? label.trim().slice(0, 120) : fileName.slice(0, 120);

        const [created] = await tx
            .insert(schema.studentCvs)
            .values({
                id: cvId,
                studentId,
                label: cvLabel,
                fileKey,
                fileName,
                mime,
                size,
                isDefault,
            })
            .returning({
                id: schema.studentCvs.id,
                studentId: schema.studentCvs.studentId,
                label: schema.studentCvs.label,
                fileName: schema.studentCvs.fileName,
                mime: schema.studentCvs.mime,
                size: schema.studentCvs.size,
                isDefault: schema.studentCvs.isDefault,
                createdAt: schema.studentCvs.createdAt,
            });

        const [[skillsCount], [projectsCount]] = await Promise.all([
            tx
                .select({ count: sql<number>`count(*)::int` })
                .from(schema.studentSkills)
                .where(eq(schema.studentSkills.studentId, studentId)),
            tx
                .select({ count: sql<number>`count(*)::int` })
                .from(schema.studentProjects)
                .where(eq(schema.studentProjects.studentId, studentId)),
        ]);

        const completeness = computeCompleteness({
            headline: profile.headline,
            bio: profile.bio,
            phone: profile.phone,
            studentCode: profile.studentCode,
            facultyId: profile.facultyId,
            majorId: profile.majorId,
            yearOfStudy: profile.yearOfStudy,
            goal: profile.goal,
            skillsCount: skillsCount?.count ?? 0,
            projectsCount: projectsCount?.count ?? 0,
            cvsCount: (cvStats?.count ?? 0) + 1,
            githubUrl: profile.githubUrl,
        });

        await tx
            .update(schema.studentProfiles)
            .set({ completeness, updatedAt: new Date() })
            .where(eq(schema.studentProfiles.id, studentId));

        await audit(tx, {
            actorId: actor.id,
            action: "student.cv_upload",
            entityType: "student_cv",
            entityId: cvId,
            after: { fileName, size, mime, completeness },
            requestId: actor.requestId,
        });

        return { ...created!, kind: "cv" as const };
    });
}

/**
 * Kiểm tra quyền, rate limit (20 lần/phút/người dùng), loại tệp thực tế (file-type) & dung lượng <= 20 MB,
 * đổi tên ngẫu nhiên rồi lưu qua StorageDriver và tạo bản ghi DB tương ứng.
 */
export async function saveUpload(actor: Actor, input: SaveUploadInput) {
    const rl = await rateLimit("upload", actor.id, UPLOAD_RATE_LIMIT, UPLOAD_WINDOW_SECONDS);
    if (!rl.ok) {
        throw new AppError("RATE_LIMITED", `Tải tệp quá nhanh, vui lòng thử lại sau ${rl.retryAfter} giây`);
    }

    const { ownerId } = await authorizeUpload(db, actor, input.kind, input.parentId);
    const verified = await validateUploadFile(input.file, input.originalName);

    const fileKey = `${folderForKind(input.kind)}/${ownerId}/${newId()}.${verified.ext}`;
    const storage = getStorage();
    await storage.put(fileKey, input.file, verified.mime);

    try {
        if (input.kind === "cv") {
            const cv = await persistCvUpload(
                actor,
                ownerId,
                fileKey,
                verified.safeOriginalName,
                verified.mime,
                verified.size,
                input.label,
            );
            log.info({ userId: actor.id, kind: input.kind, size: verified.size }, "upload saved");
            return cv;
        }

        if (input.kind === "submission") {
            log.info({ userId: actor.id, kind: input.kind, size: verified.size }, "submission upload saved");
            return {
                fileKey,
                fileName: verified.safeOriginalName,
                mime: verified.mime,
                size: verified.size,
                kind: input.submissionFileKind ?? ("REPORT" as const),
            };
        }

        if (input.kind === "challenge-attachment") {
            const row = await withTx(async (tx) => {
                const attachmentId = newId();
                const [inserted] = await tx
                    .insert(schema.challengeAttachments)
                    .values({
                        id: attachmentId,
                        challengeId: ownerId,
                        fileKey,
                        fileName: verified.safeOriginalName,
                        mime: verified.mime,
                        size: verified.size,
                    })
                    .returning({
                        id: schema.challengeAttachments.id,
                        challengeId: schema.challengeAttachments.challengeId,
                        fileName: schema.challengeAttachments.fileName,
                        mime: schema.challengeAttachments.mime,
                        size: schema.challengeAttachments.size,
                    });
                await audit(tx, {
                    actorId: actor.id,
                    action: "challenge.attachment_upload",
                    entityType: "challenge_attachment",
                    entityId: attachmentId,
                    after: { challengeId: ownerId, fileName: verified.safeOriginalName, size: verified.size },
                    requestId: actor.requestId,
                });
                return inserted!;
            });
            log.info({ userId: actor.id, kind: input.kind, size: verified.size }, "attachment upload saved");
            return { ...row, kind: "challenge-attachment" as const };
        }

        const verification = await withTx(async (tx) => {
            const verificationId = newId();
            const [inserted] = await tx
                .insert(schema.companyVerifications)
                .values({
                    id: verificationId,
                    companyId: ownerId,
                    status: "PENDING",
                    licenseFileKey: fileKey,
                    licenseFileName: verified.safeOriginalName,
                })
                .returning({
                    id: schema.companyVerifications.id,
                    companyId: schema.companyVerifications.companyId,
                    status: schema.companyVerifications.status,
                    licenseFileKey: schema.companyVerifications.licenseFileKey,
                    licenseFileName: schema.companyVerifications.licenseFileName,
                    createdAt: schema.companyVerifications.createdAt,
                });
            await audit(tx, {
                actorId: actor.id,
                action: "company.license_upload",
                entityType: "company_verification",
                entityId: verificationId,
                after: { companyId: ownerId, fileName: verified.safeOriginalName, size: verified.size },
                requestId: actor.requestId,
            });
            return inserted!;
        });
        log.info({ userId: actor.id, kind: input.kind, size: verified.size }, "license upload saved");
        return {
            id: verification.id,
            companyId: verification.companyId,
            fileKey,
            fileName: verified.safeOriginalName,
            mime: verified.mime,
            size: verified.size,
            kind: "license" as const,
        };
    } catch (err) {
        await storage.delete(fileKey).catch(() => undefined);
        throw err;
    }
}

/** Kiểm tra quyền trước khi ký URL tải xuống (thời hạn 300 giây). */
export async function getDownloadUrl(
    actor: Actor | null,
    kind: DownloadKind,
    id: string,
): Promise<{ url: string; fileName: string; expiresIn: number }> {
    const { fileKey, fileName } = await authorizeDownload(actor, kind, id);
    const url = await getStorage().signedUrl(fileKey, fileName, SIGNED_URL_TTL_SECONDS);
    return { url, fileName, expiresIn: SIGNED_URL_TTL_SECONDS };
}
