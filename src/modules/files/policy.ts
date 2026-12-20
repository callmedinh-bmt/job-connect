import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, schema, type DbOrTx } from "@/lib/db";
import type { Actor } from "@/lib/session";
import { AppError } from "../common/errors";
import { PUBLIC_CHALLENGE_STATUSES } from "../challenge/policy";

const uuidSchema = z.string().uuid();

export type UploadKind = "cv" | "challenge-attachment" | "submission" | "license";
export type DownloadKind = "cv" | "challenge-attachment" | "attachment" | "submission" | "license";

const EDITABLE_CHALLENGE_STATUSES = new Set(["DRAFT", "CHANGES_REQUESTED"]);

function assertUuid(id: string | undefined, message = "Không tìm thấy tài nguyên"): string {
    if (!id || !uuidSchema.safeParse(id).success) {
        throw new AppError("NOT_FOUND", message);
    }
    return id;
}

export async function authorizeUpload(
    dbOrTx: DbOrTx,
    actor: Actor,
    kind: UploadKind,
    parentId?: string,
): Promise<{ ownerId: string }> {
    if (kind === "cv") {
        if (actor.role !== "STUDENT") {
            throw new AppError("FORBIDDEN", "Chỉ sinh viên mới được tải lên CV");
        }
        if (!actor.studentId) {
            throw new AppError("NOT_FOUND", "Không tìm thấy hồ sơ sinh viên");
        }
        return { ownerId: actor.studentId };
    }

    if (kind === "submission") {
        if (actor.role !== "STUDENT") {
            throw new AppError("FORBIDDEN", "Chỉ sinh viên mới được tải tệp bài nộp");
        }
        if (!actor.studentId) {
            throw new AppError("NOT_FOUND", "Không tìm thấy hồ sơ sinh viên");
        }
        if (parentId) {
            const appId = assertUuid(parentId, "Không tìm thấy đơn ứng tuyển");
            const [app] = await dbOrTx
                .select({ studentId: schema.applications.studentId, status: schema.applications.status })
                .from(schema.applications)
                .where(eq(schema.applications.id, appId))
                .limit(1);
            if (!app || app.studentId !== actor.studentId) {
                throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
            }
            if (app.status !== "SHORTLISTED" && app.status !== "SUBMITTED") {
                throw new AppError("INVALID_TRANSITION", "Trạng thái đơn không cho phép nộp tệp");
            }
        }
        return { ownerId: actor.studentId };
    }

    if (kind === "challenge-attachment") {
        if (actor.role !== "COMPANY") {
            throw new AppError("FORBIDDEN", "Chỉ doanh nghiệp mới được tải tệp đính kèm bài toán");
        }
        if (!parentId) {
            throw new AppError("VALIDATION", "Thiếu mã bài toán (parentId)", { parentId: "Bắt buộc" });
        }
        const challengeId = assertUuid(parentId, "Không tìm thấy bài toán");
        const [ch] = await dbOrTx
            .select({ companyId: schema.challenges.companyId, status: schema.challenges.status })
            .from(schema.challenges)
            .where(eq(schema.challenges.id, challengeId))
            .limit(1);
        if (!ch) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
        const membership = actor.memberships.find((m) => m.companyId === ch.companyId);
        if (!membership) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
        if (membership.role !== "OWNER" && membership.role !== "RECRUITER") {
            throw new AppError("FORBIDDEN", "Vai trò của bạn không có quyền chỉnh sửa tệp bài toán");
        }
        if (!EDITABLE_CHALLENGE_STATUSES.has(ch.status)) {
            throw new AppError("INVALID_TRANSITION", "Chỉ được thêm tệp đính kèm khi bài toán đang ở trạng thái nháp hoặc cần sửa");
        }
        return { ownerId: challengeId };
    }

    if (actor.role !== "COMPANY") {
        throw new AppError("FORBIDDEN", "Chỉ doanh nghiệp mới được tải lên giấy phép");
    }
    const targetCompanyId = parentId ? assertUuid(parentId, "Không tìm thấy doanh nghiệp") : actor.memberships[0]?.companyId;
    if (!targetCompanyId) {
        throw new AppError("FORBIDDEN", "Tài khoản chưa thuộc doanh nghiệp nào");
    }
    const membership = actor.memberships.find((m) => m.companyId === targetCompanyId);
    if (!membership) {
        throw new AppError("NOT_FOUND", "Không tìm thấy doanh nghiệp");
    }
    if (membership.role !== "OWNER") {
        throw new AppError("FORBIDDEN", "Chỉ chủ sở hữu doanh nghiệp (OWNER) mới được tải lên giấy phép");
    }
    return { ownerId: targetCompanyId };
}

export async function authorizeDownload(
    actor: Actor | null,
    kind: DownloadKind,
    id: string,
): Promise<{ fileKey: string; fileName: string }> {
    const targetId = assertUuid(id);

    if (kind === "challenge-attachment" || kind === "attachment") {
        const [row] = await db
            .select({
                fileKey: schema.challengeAttachments.fileKey,
                fileName: schema.challengeAttachments.fileName,
                companyId: schema.challenges.companyId,
                status: schema.challenges.status,
            })
            .from(schema.challengeAttachments)
            .innerJoin(schema.challenges, eq(schema.challengeAttachments.challengeId, schema.challenges.id))
            .where(eq(schema.challengeAttachments.id, targetId))
            .limit(1);
        if (!row) throw new AppError("NOT_FOUND", "Không tìm thấy tệp đính kèm");
        if (PUBLIC_CHALLENGE_STATUSES.has(row.status)) {
            return { fileKey: row.fileKey, fileName: row.fileName };
        }
        if (!actor) throw new AppError("NOT_FOUND", "Không tìm thấy tệp đính kèm");
        if (actor.role === "SCHOOL") return { fileKey: row.fileKey, fileName: row.fileName };
        if (actor.role === "COMPANY" && actor.memberships.some((m) => m.companyId === row.companyId)) {
            return { fileKey: row.fileKey, fileName: row.fileName };
        }
        throw new AppError("NOT_FOUND", "Không tìm thấy tệp đính kèm");
    }

    if (!actor) {
        throw new AppError("UNAUTHENTICATED", "Bạn cần đăng nhập để tải tệp này");
    }

    if (kind === "cv") {
        const [cv] = await db
            .select({
                studentId: schema.studentCvs.studentId,
                fileKey: schema.studentCvs.fileKey,
                fileName: schema.studentCvs.fileName,
            })
            .from(schema.studentCvs)
            .where(eq(schema.studentCvs.id, targetId))
            .limit(1);
        if (!cv) throw new AppError("NOT_FOUND", "Không tìm thấy CV");

        if (actor.role === "STUDENT") {
            if (actor.studentId !== cv.studentId) throw new AppError("NOT_FOUND", "Không tìm thấy CV");
            return { fileKey: cv.fileKey, fileName: cv.fileName };
        }
        if (actor.role === "COMPANY") {
            const companyIds = actor.memberships.map((m) => m.companyId);
            if (companyIds.length === 0) throw new AppError("NOT_FOUND", "Không tìm thấy CV");
            const [app] = await db
                .select({
                    cvCopyKey: schema.applications.cvCopyKey,
                    cvCopyName: schema.applications.cvCopyName,
                })
                .from(schema.applications)
                .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
                .where(
                    and(
                        eq(schema.applications.studentId, cv.studentId),
                        inArray(schema.challenges.companyId, companyIds),
                        isNull(schema.applications.purgedAt),
                    ),
                )
                .limit(1);
            if (!app) throw new AppError("NOT_FOUND", "Không tìm thấy CV");
            return {
                fileKey: app.cvCopyKey ?? cv.fileKey,
                fileName: app.cvCopyName ?? cv.fileName,
            };
        }
        throw new AppError("FORBIDDEN", "Bạn không có quyền tải CV này");
    }

    if (kind === "submission") {
        const [row] = await db
            .select({
                fileKey: schema.submissionFiles.fileKey,
                fileName: schema.submissionFiles.fileName,
                studentId: schema.applications.studentId,
                companyId: schema.challenges.companyId,
                challengeStatus: schema.challenges.status,
            })
            .from(schema.submissionFiles)
            .innerJoin(schema.submissions, eq(schema.submissionFiles.submissionId, schema.submissions.id))
            .innerJoin(schema.applications, eq(schema.submissions.applicationId, schema.applications.id))
            .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
            .where(eq(schema.submissionFiles.id, targetId))
            .limit(1);
        if (!row) throw new AppError("NOT_FOUND", "Không tìm thấy tệp bài nộp");

        if (actor.role === "STUDENT") {
            if (actor.studentId !== row.studentId) throw new AppError("NOT_FOUND", "Không tìm thấy tệp bài nộp");
            return { fileKey: row.fileKey, fileName: row.fileName };
        }
        if (actor.role === "COMPANY") {
            const isMember = actor.memberships.some((m) => m.companyId === row.companyId);
            if (!isMember) throw new AppError("NOT_FOUND", "Không tìm thấy tệp bài nộp");
            if (row.challengeStatus !== "GRADING" && row.challengeStatus !== "CLOSED") {
                throw new AppError("FORBIDDEN", "Chỉ được tải tệp bài nộp khi bài toán ở giai đoạn chấm điểm hoặc đã kết thúc");
            }
            return { fileKey: row.fileKey, fileName: row.fileName };
        }
        throw new AppError("FORBIDDEN", "Bạn không có quyền tải tệp bài nộp này");
    }

    const [ver] = await db
        .select({
            companyId: schema.companyVerifications.companyId,
            licenseFileKey: schema.companyVerifications.licenseFileKey,
            licenseFileName: schema.companyVerifications.licenseFileName,
        })
        .from(schema.companyVerifications)
        .where(eq(schema.companyVerifications.id, targetId))
        .limit(1);
    if (!ver || !ver.licenseFileKey) throw new AppError("NOT_FOUND", "Không tìm thấy giấy phép");

    const fileName = ver.licenseFileName ?? "license";
    if (actor.role === "SCHOOL") return { fileKey: ver.licenseFileKey, fileName };
    if (actor.role === "COMPANY") {
        const membership = actor.memberships.find((m) => m.companyId === ver.companyId);
        if (!membership) throw new AppError("NOT_FOUND", "Không tìm thấy giấy phép");
        if (membership.role !== "OWNER") {
            throw new AppError("FORBIDDEN", "Chỉ chủ sở hữu doanh nghiệp mới được tải giấy phép");
        }
        return { fileKey: ver.licenseFileKey, fileName };
    }
    throw new AppError("FORBIDDEN", "Bạn không có quyền tải giấy phép này");
}
