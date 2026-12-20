import { and, asc, eq, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import type { ZodError } from "zod";
import { db, schema, type DbOrTx, type Tx } from "@/lib/db";
import { newId } from "@/lib/ids";
import { moduleLogger } from "@/lib/logger";
import { enqueue } from "@/lib/queue";
import type { Actor } from "@/lib/session";
import { getStorage } from "@/lib/storage";
import { AppError } from "../common/errors";
import { getSetting } from "../common/settings";
import { assertApplicationTransition } from "../common/state-machine";
import { audit, invalidatePublicCache, lockById, notify, recordApplicationStatus, withTx, type AfterCommit } from "../common/tx";
import type { Clock } from "../common/types";
import { applySchema, type ApplyInput } from "./dto";
import { assertCompanyActor, assertCompanyChallengeMember, assertStudentActor } from "./policy";
import { countHoldingSlots, getApplicationDetail, listApplicants, listStudentApplications } from "./queries";
import { buildProfileSnapshot } from "./snapshot";

const log = moduleLogger("application");
const DAY_MS = 86_400_000;
const PURGE_BATCH_SIZE = 200;

export { getApplicationDetail, listApplicants, listStudentApplications };

function zodFields(err: ZodError): Record<string, string> {
    const out: Record<string, string> = {};
    for (const i of err.issues) out[i.path.join(".") || "_"] ??= i.message;
    return out;
}

function isUniqueViolation(err: unknown): boolean {
    const e = err as { code?: string; cause?: { code?: string } };
    return e?.code === "23505" || e?.cause?.code === "23505";
}

function normalizeText(s: string): string {
    return s
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function validateRejectReason(reason: string): string {
    const trimmed = typeof reason === "string" ? reason.trim() : "";
    if (trimmed.length < 10) {
        throw new AppError("VALIDATION", "Lý do từ chối phải có ít nhất 10 ký tự", { reason: "Tối thiểu 10 ký tự" });
    }
    const norm = normalizeText(trimmed);
    if (norm === "diem ai thap" || norm === "vi diem ai thap") {
        throw new AppError("VALIDATION", "Không được dùng 'điểm AI thấp' làm lý do từ chối duy nhất", {
            reason: "Cần nêu lý do chuyên môn cụ thể",
        });
    }
    return trimmed;
}

function checkStudentEligibility(
    profile: { verifiedAt: Date | null; completeness: number; gpa: string | null } | undefined,
    challenge: { status: string; applyDeadline: Date | null; gpaFilterEnabled: boolean; minGpa: string | null },
    minCompleteness: number,
    now: Date,
): void {
    if (!profile) throw new AppError("NOT_FOUND", "Không tìm thấy hồ sơ sinh viên");
    if (!profile.verifiedAt) throw new AppError("FORBIDDEN", "Hồ sơ sinh viên chưa được nhà trường xác minh");
    if (profile.completeness < minCompleteness) {
        throw new AppError("FORBIDDEN", `Hồ sơ cần hoàn thiện tối thiểu ${minCompleteness}% để ứng tuyển`);
    }
    if (challenge.status !== "OPEN") {
        throw new AppError("INVALID_TRANSITION", "Bài toán hiện không mở nhận đơn ứng tuyển");
    }
    if (challenge.applyDeadline && now.getTime() >= challenge.applyDeadline.getTime()) {
        throw new AppError("DEADLINE_PASSED", "Đã quá hạn ứng tuyển cho bài toán này");
    }
    if (challenge.gpaFilterEnabled && challenge.minGpa !== null) {
        const gpa = profile.gpa !== null ? Number(profile.gpa) : null;
        if (gpa === null || gpa < Number(challenge.minGpa)) {
            throw new AppError("FORBIDDEN", `Bài toán yêu cầu GPA tối thiểu ${challenge.minGpa}`);
        }
    }
}

async function loadApplyEntities(
    dbOrTx: DbOrTx,
    studentId: string,
    challengeId: string,
    cvId: string | null,
    lockChallengeShare: boolean,
) {
    const chQuery = dbOrTx.select().from(schema.challenges).where(eq(schema.challenges.id, challengeId));
    const [profiles, challenges, cvs, existing] = await Promise.all([
        dbOrTx.select().from(schema.studentProfiles).where(eq(schema.studentProfiles.id, studentId)).limit(1),
        (lockChallengeShare ? chQuery.for("share") : chQuery).limit(1),
        cvId
            ? dbOrTx
                  .select()
                  .from(schema.studentCvs)
                  .where(and(eq(schema.studentCvs.id, cvId), eq(schema.studentCvs.studentId, studentId)))
                  .limit(1)
            : Promise.resolve([]),
        dbOrTx
            .select({ id: schema.applications.id })
            .from(schema.applications)
            .where(and(eq(schema.applications.challengeId, challengeId), eq(schema.applications.studentId, studentId)))
            .limit(1),
    ]);
    const challenge = challenges[0];
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    if (cvId && !cvs[0]) throw new AppError("NOT_FOUND", "Không tìm thấy CV đã chọn");
    return { profile: profiles[0], challenge, cv: cvs[0] ?? null, alreadyApplied: Boolean(existing[0]) };
}

async function copyCvOutsideTx(
    applicationId: string,
    cv: { fileKey: string; fileName: string; mime: string } | null,
): Promise<{ cvCopyKey: string | null; cvCopyName: string | null }> {
    if (!cv) return { cvCopyKey: null, cvCopyName: null };
    const storage = getStorage();
    const bytes = await storage.read(cv.fileKey);
    if (!bytes) throw new AppError("NOT_FOUND", "Không tìm thấy tệp CV gốc");
    const safeName = cv.fileName.replace(/[\\/]/g, "_").replace(/\.\./g, "_");
    const cvCopyKey = `applications/${applicationId}/cv-${safeName}`;
    await storage.put(cvCopyKey, bytes, cv.mime);
    return { cvCopyKey, cvCopyName: cv.fileName };
}

async function insertConsents(
    tx: Tx,
    userId: string,
    applicationId: string,
    consentsInput: ApplyInput["consents"],
    ipTermsVersion: number,
    now: Date,
): Promise<void> {
    await tx.insert(schema.consents).values([
        { id: newId(), userId, applicationId, type: "DATA_PROCESSING", granted: true, termsVersion: consentsInput.termsVersion, grantedAt: now },
        { id: newId(), userId, applicationId, type: "IP_TERMS", granted: true, termsVersion: String(ipTermsVersion), grantedAt: now },
        { id: newId(), userId, applicationId, type: "RETAIN_PROFILE", granted: consentsInput.retainProfile, termsVersion: consentsInput.termsVersion, grantedAt: now },
    ]);
}

async function notifyCompanyNewApplication(
    tx: Tx,
    after: AfterCommit,
    challenge: { id: string; companyId: string; title: string },
    applicationId: string,
): Promise<void> {
    const members = await tx
        .select({ userId: schema.companyMembers.userId })
        .from(schema.companyMembers)
        .where(eq(schema.companyMembers.companyId, challenge.companyId));
    for (const m of members) {
        await notify(tx, after, {
            userId: m.userId,
            type: "APPLICATION_RECEIVED",
            title: "Có ứng viên mới ứng tuyển",
            body: `Bài toán "${challenge.title}" vừa nhận một đơn ứng tuyển mới.`,
            link: `/company/challenges/${challenge.id}/applicants`,
            dedupeKey: `app-received:${applicationId}:${m.userId}`,
        });
    }
}

async function persistApplicationTx(
    tx: Tx,
    after: AfterCommit,
    params: {
        actor: Actor;
        studentId: string;
        challenge: typeof schema.challenges.$inferSelect;
        applicationId: string;
        data: ApplyInput;
        profileSnapshot: Record<string, unknown>;
        cvCopyKey: string | null;
        cvCopyName: string | null;
        now: Date;
    },
): Promise<void> {
    const { actor, studentId, challenge, applicationId, data, profileSnapshot, cvCopyKey, cvCopyName, now } = params;
    await tx.insert(schema.applications).values({
        id: applicationId,
        challengeId: challenge.id,
        studentId,
        status: "APPLIED",
        motivation: data.motivation,
        cvId: data.cvId,
        profileSnapshot,
        cvCopyKey,
        cvCopyName,
        retainConsent: data.consents.retainProfile,
        appliedAt: now,
        createdAt: now,
        updatedAt: now,
    });
    await insertConsents(tx, actor.id, applicationId, data.consents, challenge.ipTermsVersion, now);
    await recordApplicationStatus(tx, applicationId, null, "APPLIED", actor.id);
    await audit(tx, {
        actorId: actor.id,
        action: "application.apply",
        entityType: "application",
        entityId: applicationId,
        after: { challengeId: challenge.id, status: "APPLIED", retainConsent: data.consents.retainProfile },
        requestId: actor.requestId,
    });
    await notifyCompanyNewApplication(tx, after, challenge, applicationId);
    after.push(() => enqueue("match.compute", { challengeId: challenge.id, studentId, applicationId, snapshot: true }, { jobId: `match-snapshot_${applicationId}` }));
    after.push(() => invalidatePublicCache());
}

/** Sinh viên ứng tuyển vào bài toán đang mở. */
export async function apply(
    actor: Actor,
    challengeId: string,
    input: ApplyInput,
    clock?: Clock,
): Promise<{ applicationId: string }> {
    const studentId = assertStudentActor(actor);
    const parsed = applySchema.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION", "Dữ liệu ứng tuyển không hợp lệ", zodFields(parsed.error));
    const data = parsed.data;
    const now = clock?.now ?? new Date();
    const minCompleteness = await getSetting("profile.minCompleteness");

    const pre = await loadApplyEntities(db, studentId, challengeId, data.cvId, false);
    checkStudentEligibility(pre.profile, pre.challenge, minCompleteness, now);
    if (pre.alreadyApplied) throw new AppError("CONFLICT", "Bạn đã ứng tuyển bài toán này");

    const applicationId = newId();
    const { cvCopyKey, cvCopyName } = await copyCvOutsideTx(applicationId, pre.cv);

    try {
        await withTx(async (tx, after) => {
            const cur = await loadApplyEntities(tx, studentId, challengeId, data.cvId, true);
            checkStudentEligibility(cur.profile, cur.challenge, minCompleteness, now);
            if (cur.alreadyApplied) throw new AppError("CONFLICT", "Bạn đã ứng tuyển bài toán này");
            const profileSnapshot = await buildProfileSnapshot(tx, studentId);
            await persistApplicationTx(tx, after, {
                actor, studentId, challenge: cur.challenge, applicationId, data, profileSnapshot, cvCopyKey, cvCopyName, now,
            });
        });
    } catch (err) {
        if (cvCopyKey) await getStorage().delete(cvCopyKey).catch(() => undefined);
        if (isUniqueViolation(err)) throw new AppError("CONFLICT", "Bạn đã ứng tuyển bài toán này");
        throw err;
    }

    log.info({ applicationId, challengeId }, "application created");
    return { applicationId };
}

/** Sinh viên rút đơn (APPLIED | SHORTLISTED → WITHDRAWN); trả lại suất ngay lập tức. */
export async function withdraw(actor: Actor, applicationId: string): Promise<void> {
    const studentId = assertStudentActor(actor);
    await withTx(async (tx, after) => {
        const app = await lockById(tx, schema.applications, applicationId);
        if (!app || app.studentId !== studentId) throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
        assertApplicationTransition(app.status, "WITHDRAWN");
        const now = new Date();
        await tx.update(schema.applications).set({ status: "WITHDRAWN", decidedAt: now, updatedAt: now }).where(eq(schema.applications.id, applicationId));
        await recordApplicationStatus(tx, applicationId, app.status, "WITHDRAWN", actor.id);
        await audit(tx, {
            actorId: actor.id,
            action: "application.withdraw",
            entityType: "application",
            entityId: applicationId,
            before: { status: app.status },
            after: { status: "WITHDRAWN" },
            requestId: actor.requestId,
        });
        after.push(() => invalidatePublicCache());
    });
    log.info({ applicationId }, "application withdrawn");
}

async function lockChallengeApplications(tx: Tx, challengeId: string, uniqueIds: string[]) {
    const sortedIds = [...uniqueIds].sort();
    const rows = await tx
        .select()
        .from(schema.applications)
        .where(and(eq(schema.applications.challengeId, challengeId), inArray(schema.applications.id, sortedIds)))
        .orderBy(asc(schema.applications.id))
        .for("update");
    if (rows.length !== uniqueIds.length) throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
    return rows;
}

async function countHoldingSlotsTx(tx: Tx, challengeId: string): Promise<number> {
    const [row] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.applications)
        .where(
            and(
                eq(schema.applications.challengeId, challengeId),
                sql`${schema.applications.shortlistedAt} IS NOT NULL`,
                ne(schema.applications.status, "WITHDRAWN"),
            ),
        );
    return row?.n ?? 0;
}

async function notifyStudentsByIds(
    tx: Tx,
    after: AfterCommit,
    studentIds: string[],
    build: (studentId: string, userId: string) => Parameters<typeof notify>[2],
): Promise<void> {
    if (studentIds.length === 0) return;
    const rows = await tx
        .select({ id: schema.studentProfiles.id, userId: schema.studentProfiles.userId })
        .from(schema.studentProfiles)
        .where(inArray(schema.studentProfiles.id, studentIds));
    for (const r of rows) await notify(tx, after, build(r.id, r.userId));
}

async function persistShortlistTx(
    tx: Tx,
    after: AfterCommit,
    actor: Actor,
    challenge: { id: string; title: string },
    apps: (typeof schema.applications.$inferSelect)[],
    now: Date,
): Promise<void> {
    await tx
        .update(schema.applications)
        .set({ status: "SHORTLISTED", shortlistedAt: now, updatedAt: now })
        .where(inArray(schema.applications.id, apps.map((a) => a.id)));
    for (const a of apps) {
        await recordApplicationStatus(tx, a.id, a.status, "SHORTLISTED", actor.id);
        await audit(tx, {
            actorId: actor.id,
            action: "application.shortlist",
            entityType: "application",
            entityId: a.id,
            before: { status: a.status },
            after: { status: "SHORTLISTED" },
            requestId: actor.requestId,
        });
    }
    const appByStudent = new Map(apps.map((a) => [a.studentId, a.id]));
    await notifyStudentsByIds(tx, after, apps.map((a) => a.studentId), (sid, uid) => ({
        userId: uid,
        type: "APPLICATION_STATUS",
        title: "Bạn đã qua vòng hồ sơ",
        body: `Đơn ứng tuyển bài toán "${challenge.title}" đã được chọn vào vòng làm bài.`,
        link: `/student/applications/${appByStudent.get(sid)}`,
        dedupeKey: `app-shortlist:${appByStudent.get(sid)}`,
    }));
}

/** Doanh nghiệp chọn ứng viên vào vòng làm bài (all-or-nothing, chống vượt suất đồng thời). */
export async function shortlist(
    actor: Actor,
    challengeId: string,
    applicationIds: string[],
    clock?: Clock,
): Promise<{ shortlisted: number; slotsLeft: number }> {
    assertCompanyActor(actor);
    const uniqueIds = Array.from(new Set(applicationIds));
    if (uniqueIds.length === 0) throw new AppError("VALIDATION", "Vui lòng chọn ít nhất một đơn ứng tuyển");
    const now = clock?.now ?? new Date();

    const result = await withTx(async (tx, after) => {
        const challenge = await lockById(tx, schema.challenges, challengeId);
        if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
        assertCompanyChallengeMember(actor, challenge.companyId, ["OWNER", "RECRUITER"]);
        if (challenge.status !== "OPEN" && challenge.status !== "SCREENING") {
            throw new AppError("INVALID_TRANSITION", "Chỉ được chọn ứng viên khi bài toán đang mở hoặc lọc hồ sơ");
        }
        const apps = await lockChallengeApplications(tx, challengeId, uniqueIds);
        for (const a of apps) assertApplicationTransition(a.status, "SHORTLISTED");

        const holding = await countHoldingSlotsTx(tx, challengeId);
        if (holding + apps.length > challenge.candidateSlots) {
            throw new AppError("QUOTA_EXCEEDED", "Số lượng chọn vượt quá số suất làm bài còn lại");
        }
        await persistShortlistTx(tx, after, actor, challenge, apps, now);
        return { shortlisted: apps.length, slotsLeft: challenge.candidateSlots - (holding + apps.length) };
    });

    log.info({ challengeId, count: result.shortlisted }, "applications shortlisted");
    return result;
}

async function persistRejectTx(
    tx: Tx,
    after: AfterCommit,
    actor: Actor,
    challenge: { title: string },
    apps: (typeof schema.applications.$inferSelect)[],
    cleanReason: string,
    retentionDays: number,
): Promise<void> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + retentionDays * DAY_MS);
    const noRetainIds = apps.filter((a) => !a.retainConsent).map((a) => a.id);
    const retainIds = apps.filter((a) => a.retainConsent).map((a) => a.id);

    if (noRetainIds.length > 0) {
        await tx
            .update(schema.applications)
            .set({ status: "REJECTED", statusReason: cleanReason, decidedAt: now, retentionExpiresAt: expiresAt, updatedAt: now })
            .where(inArray(schema.applications.id, noRetainIds));
    }
    if (retainIds.length > 0) {
        await tx
            .update(schema.applications)
            .set({ status: "REJECTED", statusReason: cleanReason, decidedAt: now, updatedAt: now })
            .where(inArray(schema.applications.id, retainIds));
    }
    for (const a of apps) {
        await recordApplicationStatus(tx, a.id, a.status, "REJECTED", actor.id, cleanReason);
        await audit(tx, {
            actorId: actor.id,
            action: "application.reject",
            entityType: "application",
            entityId: a.id,
            before: { status: a.status },
            after: { status: "REJECTED", reason: cleanReason },
            requestId: actor.requestId,
        });
    }
    const appByStudent = new Map(apps.map((a) => [a.studentId, a.id]));
    await notifyStudentsByIds(tx, after, apps.map((a) => a.studentId), (sid, uid) => ({
        userId: uid,
        type: "APPLICATION_STATUS",
        title: "Cập nhật kết quả hồ sơ",
        body: `Đơn ứng tuyển bài toán "${challenge.title}" chưa phù hợp ở vòng này: ${cleanReason}`,
        link: `/student/applications/${appByStudent.get(sid)}`,
        dedupeKey: `app-reject:${appByStudent.get(sid)}`,
    }));
}

/** Doanh nghiệp từ chối ứng viên ở trạng thái APPLIED (all-or-nothing, lý do >= 10 ký tự). */
export async function rejectApplications(
    actor: Actor,
    challengeId: string,
    applicationIds: string[],
    reason: string,
): Promise<{ rejected: number }> {
    assertCompanyActor(actor);
    const cleanReason = validateRejectReason(reason);
    const uniqueIds = Array.from(new Set(applicationIds));
    if (uniqueIds.length === 0) throw new AppError("VALIDATION", "Vui lòng chọn ít nhất một đơn ứng tuyển");
    const retentionDays = await getSetting("retention.days");

    const rejected = await withTx(async (tx, after) => {
        const challenge = await lockById(tx, schema.challenges, challengeId);
        if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
        assertCompanyChallengeMember(actor, challenge.companyId, ["OWNER", "RECRUITER"]);

        const apps = await lockChallengeApplications(tx, challengeId, uniqueIds);
        for (const a of apps) assertApplicationTransition(a.status, "REJECTED", cleanReason);
        await persistRejectTx(tx, after, actor, challenge, apps, cleanReason, retentionDays);
        return apps.length;
    });

    log.info({ challengeId, count: rejected }, "applications rejected");
    return { rejected };
}

/** Số suất còn lại = candidateSlots − số đơn đang giữ suất. */
export async function getSlotsLeft(challengeId: string): Promise<number> {
    const [challenge] = await db
        .select({ candidateSlots: schema.challenges.candidateSlots })
        .from(schema.challenges)
        .where(eq(schema.challenges.id, challengeId))
        .limit(1);
    if (!challenge) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    const holding = await countHoldingSlots(challengeId);
    return Math.max(0, challenge.candidateSlots - holding);
}

async function purgeExpiredBatch(now: Date): Promise<number> {
    return withTx(async (tx, after) => {
        const rows = await tx
            .select({ id: schema.applications.id, cvCopyKey: schema.applications.cvCopyKey })
            .from(schema.applications)
            .where(
                and(
                    lte(schema.applications.retentionExpiresAt, now),
                    isNull(schema.applications.purgedAt),
                    eq(schema.applications.retainConsent, false),
                    ne(schema.applications.status, "SELECTED"),
                ),
            )
            .orderBy(asc(schema.applications.id))
            .limit(PURGE_BATCH_SIZE)
            .for("update");
        if (rows.length === 0) return 0;

        const ids = rows.map((r) => r.id);
        await tx
            .update(schema.applications)
            .set({ profileSnapshot: null, cvCopyKey: null, cvCopyName: null, purgedAt: now, updatedAt: now })
            .where(inArray(schema.applications.id, ids));
        await tx.delete(schema.matchScores).where(inArray(schema.matchScores.applicationId, ids));

        for (const r of rows) {
            await audit(tx, {
                actorId: null,
                action: "application.purge_expired",
                entityType: "application",
                entityId: r.id,
                after: { purgedAt: now.toISOString() },
            });
            if (r.cvCopyKey) {
                const key = r.cvCopyKey;
                after.push(() => getStorage().delete(key));
            }
        }
        return rows.length;
    });
}

/** Xóa dữ liệu hết hạn lưu (quy tắc 16, worker gọi). Idempotent. */
export async function purgeExpired(clock?: Clock): Promise<{ purged: number }> {
    const now = clock?.now ?? new Date();
    let totalPurged = 0;
    while (true) {
        const count = await purgeExpiredBatch(now);
        totalPurged += count;
        if (count < PURGE_BATCH_SIZE) break;
    }
    log.info({ purged: totalPurged }, "purged expired applications");
    return { purged: totalPurged };
}
