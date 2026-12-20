import { asc, eq, inArray, sql } from "drizzle-orm";
import type { ZodError } from "zod";
import { db, schema, type Tx } from "@/lib/db";
import { newId } from "@/lib/ids";
import { moduleLogger } from "@/lib/logger";
import type { Actor } from "@/lib/session";
import { submissionSchema, type SubmissionInput } from "../application/dto";
import { AppError } from "../common/errors";
import { audit, lockById, notify, recordApplicationStatus, withTx, type AfterCommit } from "../common/tx";
import type { Clock } from "../common/types";
import { assertSubmissionActor, assertSubmissionViewAccess } from "./policy";

const log = moduleLogger("submission");

function zodFields(err: ZodError): Record<string, string> {
    const out: Record<string, string> = {};
    for (const i of err.issues) out[i.path.join(".") || "_"] ??= i.message;
    return out;
}

function validateSubmissionInput(input: SubmissionInput): SubmissionInput {
    const parsed = submissionSchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Dữ liệu nộp bài không hợp lệ", zodFields(parsed.error));
    }
    const d = parsed.data;
    const hasArtifact = Boolean(d.repoUrl || d.demoUrl || d.videoUrl || d.files.length > 0);
    if (!hasArtifact) {
        throw new AppError("VALIDATION", "Phải cung cấp ít nhất một sản phẩm (liên kết hoặc tệp đính kèm)");
    }
    return d;
}

async function loadAndCheckSubmissionTarget(tx: Tx, applicationId: string, studentId: string, now: Date) {
    const app = await lockById(tx, schema.applications, applicationId);
    if (!app || app.studentId !== studentId) {
        throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
    }
    const [challenge] = await tx
        .select({
            id: schema.challenges.id,
            companyId: schema.challenges.companyId,
            title: schema.challenges.title,
            status: schema.challenges.status,
            submitDeadline: schema.challenges.submitDeadline,
        })
        .from(schema.challenges)
        .where(eq(schema.challenges.id, app.challengeId))
        .limit(1);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    if (challenge.status !== "IN_PROGRESS") {
        throw new AppError("INVALID_TRANSITION", "Bài toán hiện không ở giai đoạn làm bài");
    }
    if (app.status !== "SHORTLISTED" && app.status !== "SUBMITTED") {
        throw new AppError("INVALID_TRANSITION", "Trạng thái đơn không hợp lệ để nộp bài");
    }
    if (challenge.submitDeadline && now.getTime() > challenge.submitDeadline.getTime()) {
        throw new AppError("DEADLINE_PASSED", "Đã quá hạn nộp bài");
    }
    return { app, challenge };
}

async function insertSubmissionVersion(
    tx: Tx,
    applicationId: string,
    data: SubmissionInput,
    now: Date,
): Promise<{ submissionId: string; version: number }> {
    const [verRow] = await tx
        .select({ maxVer: sql<number>`coalesce(max(${schema.submissions.version}), 0)::int` })
        .from(schema.submissions)
        .where(eq(schema.submissions.applicationId, applicationId));
    const version = (verRow?.maxVer ?? 0) + 1;
    const submissionId = newId();

    await tx.insert(schema.submissions).values({
        id: submissionId,
        applicationId,
        version,
        repoUrl: data.repoUrl ?? null,
        demoUrl: data.demoUrl ?? null,
        videoUrl: data.videoUrl ?? null,
        notes: data.notes,
        submittedAt: now,
        createdAt: now,
        updatedAt: now,
    });
    if (data.files.length > 0) {
        await tx.insert(schema.submissionFiles).values(
            data.files.map((f) => ({
                id: newId(),
                submissionId,
                kind: f.kind,
                fileKey: f.fileKey,
                fileName: f.fileName,
                mime: f.mime,
                size: f.size,
            })),
        );
    }
    return { submissionId, version };
}

async function notifyCompanySubmission(
    tx: Tx,
    after: AfterCommit,
    challenge: { id: string; companyId: string; title: string },
    submissionId: string,
    version: number,
): Promise<void> {
    const members = await tx
        .select({ userId: schema.companyMembers.userId })
        .from(schema.companyMembers)
        .where(eq(schema.companyMembers.companyId, challenge.companyId));
    for (const m of members) {
        await notify(tx, after, {
            userId: m.userId,
            type: "SUBMISSION_RECEIVED",
            title: "Ứng viên đã nộp bài",
            body: `Bài toán "${challenge.title}" vừa nhận bản nộp v${version}.`,
            link: `/company/challenges/${challenge.id}/grading`,
            dedupeKey: `sub-received:${submissionId}:${m.userId}`,
        });
    }
}

/**
 * Nộp bài (STUDENT chủ đơn). Khóa dòng đơn (FOR UPDATE), tăng version, giữ mọi phiên bản.
 * Lần đầu chuyển SHORTLISTED → SUBMITTED, đặt submittedAt = thời điểm bản đầu.
 */
export async function submitWork(
    actor: Actor,
    applicationId: string,
    input: SubmissionInput,
    clock?: Clock,
): Promise<{ version: number }> {
    const studentId = assertSubmissionActor(actor);
    const data = validateSubmissionInput(input);
    const now = clock?.now ?? new Date();

    const version = await withTx(async (tx, after) => {
        const { app, challenge } = await loadAndCheckSubmissionTarget(tx, applicationId, studentId, now);
        const { submissionId, version: nextVersion } = await insertSubmissionVersion(tx, applicationId, data, now);
        if (app.status === "SHORTLISTED") {
            await tx
                .update(schema.applications)
                .set({ status: "SUBMITTED", submittedAt: app.submittedAt ?? now, updatedAt: now })
                .where(eq(schema.applications.id, applicationId));
            await recordApplicationStatus(tx, applicationId, "SHORTLISTED", "SUBMITTED", actor.id);
        }
        await audit(tx, {
            actorId: actor.id,
            action: "submission.submit",
            entityType: "submission",
            entityId: submissionId,
            after: { applicationId, version: nextVersion },
            requestId: actor.requestId,
        });
        await notifyCompanySubmission(tx, after, challenge, submissionId, nextVersion);
        return nextVersion;
    });

    log.info({ applicationId, version }, "submission created");
    return { version };
}

async function loadFilesBySubmission(submissionIds: string[]) {
    const files = await db
        .select({
            id: schema.submissionFiles.id,
            submissionId: schema.submissionFiles.submissionId,
            fileName: schema.submissionFiles.fileName,
            size: schema.submissionFiles.size,
            kind: schema.submissionFiles.kind,
        })
        .from(schema.submissionFiles)
        .where(inArray(schema.submissionFiles.submissionId, submissionIds));

    const bySub = new Map<string, { id: string; fileName: string; size: number; kind: string }[]>();
    for (const f of files) {
        const list = bySub.get(f.submissionId) ?? [];
        list.push({ id: f.id, fileName: f.fileName, size: f.size, kind: f.kind });
        bySub.set(f.submissionId, list);
    }
    return bySub;
}

/** Liệt kê các phiên bản bài nộp theo quyền của actor. */
export async function listSubmissionVersions(actor: Actor, applicationId: string) {
    const [row] = await db
        .select({
            studentId: schema.applications.studentId,
            companyId: schema.challenges.companyId,
            challengeStatus: schema.challenges.status,
        })
        .from(schema.applications)
        .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
        .where(eq(schema.applications.id, applicationId))
        .limit(1);
    if (!row) throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
    assertSubmissionViewAccess(actor, { studentId: row.studentId }, { companyId: row.companyId, status: row.challengeStatus });

    const subs = await db
        .select()
        .from(schema.submissions)
        .where(eq(schema.submissions.applicationId, applicationId))
        .orderBy(asc(schema.submissions.version));
    if (subs.length === 0) return [];

    const filesBySub = await loadFilesBySubmission(subs.map((s) => s.id));
    const maxVersion = subs[subs.length - 1]!.version;
    return subs.map((s) => ({
        version: s.version,
        submittedAt: s.submittedAt,
        isFinal: s.version === maxVersion,
        repoUrl: s.repoUrl,
        demoUrl: s.demoUrl,
        videoUrl: s.videoUrl,
        notes: s.notes,
        files: filesBySub.get(s.id) ?? [],
    }));
}
