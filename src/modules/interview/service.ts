import { and, asc, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/lib/db";
import { newId } from "@/lib/ids";
import { moduleLogger } from "@/lib/logger";
import { cacheDelPrefix } from "@/lib/redis";
import type { Actor } from "@/lib/session";
import type { InterviewStatus } from "../common/enums";
import { AppError } from "../common/errors";
import { assertApplicationTransition } from "../common/state-machine";
import { audit, lockById, notify, recordApplicationStatus, withTx, type AfterCommit } from "../common/tx";
import type { Clock } from "../common/types";
import {
    proposeInterviewSchema,
    rescheduleInterviewSchema,
    respondInterviewSchema,
    type ProposeInterviewInput,
    type RescheduleInterviewInput,
    type RespondInterviewAction,
} from "./dto";
import {
    assertCompanyInterviewActor,
    assertCompanyInterviewWriter,
    assertStudentInterviewActor,
    assertUuidOrNotFound,
    resolveCompanyIdForInterviews,
} from "./policy";

const log = moduleLogger("interview");

const ACTIVE_INTERVIEW_STATUSES: InterviewStatus[] = ["PROPOSED", "CONFIRMED", "RESCHEDULE_REQUESTED"];
const NON_CANCELLED_STATUSES: InterviewStatus[] = ["PROPOSED", "CONFIRMED", "RESCHEDULE_REQUESTED", "DONE"];

export interface InterviewSummary {
    id: string;
    applicationId: string;
    scheduledAt: Date;
    durationMinutes: number;
    location: string;
    status: InterviewStatus;
    studentNote: string | null;
}

async function assertNoStudentConflict(
    tx: Tx,
    studentId: string,
    scheduledAt: Date,
    durationMinutes: number,
    excludeInterviewId?: string,
): Promise<void> {
    const endAt = new Date(scheduledAt.getTime() + durationMinutes * 60_000);
    const conds = [
        eq(schema.applications.studentId, studentId),
        inArray(schema.interviews.status, ACTIVE_INTERVIEW_STATUSES),
        sql`${schema.interviews.scheduledAt} < ${endAt}`,
        sql`(${schema.interviews.scheduledAt} + make_interval(mins => ${schema.interviews.durationMinutes})) > ${scheduledAt}`,
    ];
    if (excludeInterviewId) conds.push(ne(schema.interviews.id, excludeInterviewId));

    const conflict = await tx
        .select({ id: schema.interviews.id })
        .from(schema.interviews)
        .innerJoin(schema.applications, eq(schema.interviews.applicationId, schema.applications.id))
        .where(and(...conds))
        .limit(1);

    if (conflict.length > 0) {
        throw new AppError("CONFLICT", "Ứng viên đã có lịch phỏng vấn trùng khung giờ này");
    }
}

async function notifyCompanyRecruiters(
    tx: Tx,
    after: AfterCommit,
    companyId: string,
    payload: { title: string; body: string; link: string; dedupeKey: string },
): Promise<void> {
    const members = await tx
        .select({ userId: schema.companyMembers.userId })
        .from(schema.companyMembers)
        .where(
            and(
                eq(schema.companyMembers.companyId, companyId),
                inArray(schema.companyMembers.role, ["OWNER", "RECRUITER"]),
            ),
        );
    for (const m of members) {
        await notify(tx, after, {
            userId: m.userId,
            type: "INTERVIEW",
            title: payload.title,
            body: payload.body,
            link: payload.link,
            dedupeKey: `${payload.dedupeKey}:${m.userId}`,
        });
    }
}

function scheduleDashboardInvalidation(after: AfterCommit, studentUserId: string, companyId: string): void {
    after.push(() => cacheDelPrefix(`dash:STUDENT:${studentUserId}`));
    after.push(() => cacheDelPrefix(`dash:COMPANY:${companyId}`));
}

async function loadInterviewContext(tx: Tx, interviewId: string) {
    const [row] = await tx
        .select({
            interview: schema.interviews,
            applicationId: schema.applications.id,
            studentId: schema.applications.studentId,
            studentUserId: schema.studentProfiles.userId,
            challengeId: schema.challenges.id,
            challengeTitle: schema.challenges.title,
            companyId: schema.challenges.companyId,
        })
        .from(schema.interviews)
        .innerJoin(schema.applications, eq(schema.interviews.applicationId, schema.applications.id))
        .innerJoin(schema.studentProfiles, eq(schema.applications.studentId, schema.studentProfiles.id))
        .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
        .where(eq(schema.interviews.id, interviewId))
        .limit(1);
    return row;
}

/**
 * Đề xuất lịch phỏng vấn (COMPANY OWNER|RECRUITER).
 * Chuyển đơn GRADED → INTERVIEW trong cùng transaction, khóa student + application, kiểm tra trùng lịch.
 */
export async function proposeInterview(
    actor: Actor,
    applicationId: string,
    rawInput: ProposeInterviewInput,
    clock?: Clock,
): Promise<InterviewSummary> {
    assertCompanyInterviewActor(actor);
    assertUuidOrNotFound(applicationId, "Không tìm thấy đơn ứng tuyển");
    const input = proposeInterviewSchema.parse(rawInput);
    const now = clock?.now ?? new Date();
    if (input.scheduledAt.getTime() <= now.getTime()) {
        throw new AppError("VALIDATION", "Thời gian phỏng vấn phải ở tương lai", { scheduledAt: "Phải lớn hơn hiện tại" });
    }

    const created = await withTx(async (tx, after) => {
        const [meta] = await tx
            .select({
                studentId: schema.applications.studentId,
                studentUserId: schema.studentProfiles.userId,
                companyId: schema.challenges.companyId,
                challengeTitle: schema.challenges.title,
            })
            .from(schema.applications)
            .innerJoin(schema.studentProfiles, eq(schema.applications.studentId, schema.studentProfiles.id))
            .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
            .where(eq(schema.applications.id, applicationId))
            .limit(1);
        if (!meta) throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");
        assertCompanyInterviewWriter(actor, meta.companyId);

        // Khóa theo thứ tự cố định: studentProfiles -> applications để tránh deadlock khi kiểm tra trùng lịch
        await lockById(tx, schema.studentProfiles, meta.studentId);
        const app = await lockById(tx, schema.applications, applicationId);
        if (!app) throw new AppError("NOT_FOUND", "Không tìm thấy đơn ứng tuyển");

        if (app.status === "GRADED") {
            assertApplicationTransition(app.status, "INTERVIEW");
            await tx.update(schema.applications).set({ status: "INTERVIEW", updatedAt: now }).where(eq(schema.applications.id, app.id));
            await recordApplicationStatus(tx, app.id, "GRADED", "INTERVIEW", actor.id);
        } else if (app.status !== "INTERVIEW") {
            assertApplicationTransition(app.status, "INTERVIEW");
        }

        const existing = await tx
            .select({ id: schema.interviews.id })
            .from(schema.interviews)
            .where(and(eq(schema.interviews.applicationId, app.id), inArray(schema.interviews.status, NON_CANCELLED_STATUSES)))
            .limit(1);
        if (existing.length > 0) {
            throw new AppError("CONFLICT", "Đơn ứng tuyển này đã có lịch phỏng vấn đang hoạt động");
        }

        await assertNoStudentConflict(tx, meta.studentId, input.scheduledAt, input.durationMinutes);

        const id = newId();
        await tx.insert(schema.interviews).values({
            id,
            applicationId: app.id,
            scheduledAt: input.scheduledAt,
            durationMinutes: input.durationMinutes,
            location: input.location,
            status: "PROPOSED",
            createdAt: now,
            updatedAt: now,
        });

        await audit(tx, {
            actorId: actor.id,
            action: "interview.propose",
            entityType: "interview",
            entityId: id,
            after: { applicationId: app.id, scheduledAt: input.scheduledAt.toISOString(), durationMinutes: input.durationMinutes, location: input.location },
            requestId: actor.requestId,
        });
        await notify(tx, after, {
            userId: meta.studentUserId,
            type: "INTERVIEW",
            title: "Lời mời phỏng vấn mới",
            body: `Bạn có lời mời phỏng vấn cho bài toán "${meta.challengeTitle}" vào lúc ${input.scheduledAt.toISOString()}.`,
            link: "/student/interviews",
            dedupeKey: `interview-propose:${id}`,
        });
        scheduleDashboardInvalidation(after, meta.studentUserId, meta.companyId);

        return {
            id,
            applicationId: app.id,
            scheduledAt: input.scheduledAt,
            durationMinutes: input.durationMinutes,
            location: input.location,
            status: "PROPOSED" as const,
            studentNote: null,
        };
    });

    log.info({ interviewId: created.id, applicationId }, "interview proposed");
    return created;
}

/** Sinh viên phản hồi lời mời phỏng vấn: CONFIRM hoặc REQUEST_RESCHEDULE. */
export async function respondInterview(
    actor: Actor,
    interviewId: string,
    action: RespondInterviewAction,
    note?: string,
    clock?: Clock,
): Promise<{ id: string; status: InterviewStatus; studentNote: string | null }> {
    const studentId = assertStudentInterviewActor(actor);
    assertUuidOrNotFound(interviewId);
    const parsed = respondInterviewSchema.parse({ action, note });
    const now = clock?.now ?? new Date();

    const result = await withTx(async (tx, after) => {
        const locked = await lockById(tx, schema.interviews, interviewId);
        if (!locked) throw new AppError("NOT_FOUND", "Không tìm thấy lịch phỏng vấn");
        const ctx = await loadInterviewContext(tx, interviewId);
        if (!ctx || ctx.studentId !== studentId) {
            throw new AppError("NOT_FOUND", "Không tìm thấy lịch phỏng vấn");
        }
        if (locked.status !== "PROPOSED") {
            throw new AppError("INVALID_TRANSITION", `Không thể phản hồi lịch phỏng vấn ở trạng thái ${locked.status}`);
        }

        const nextStatus: InterviewStatus = parsed.action === "CONFIRM" ? "CONFIRMED" : "RESCHEDULE_REQUESTED";
        const cleanNote = parsed.note?.trim() || null;
        await tx
            .update(schema.interviews)
            .set({ status: nextStatus, studentNote: cleanNote, updatedAt: now })
            .where(eq(schema.interviews.id, interviewId));

        await audit(tx, {
            actorId: actor.id,
            action: parsed.action === "CONFIRM" ? "interview.confirm" : "interview.request_reschedule",
            entityType: "interview",
            entityId: interviewId,
            before: { status: locked.status },
            after: { status: nextStatus, studentNote: cleanNote },
            requestId: actor.requestId,
        });
        await notifyCompanyRecruiters(tx, after, ctx.companyId, {
            title: parsed.action === "CONFIRM" ? "Ứng viên đã xác nhận phỏng vấn" : "Ứng viên xin đổi lịch phỏng vấn",
            body: parsed.action === "CONFIRM"
                ? `Ứng viên đã xác nhận lịch phỏng vấn cho bài toán "${ctx.challengeTitle}".`
                : `Ứng viên đề nghị đổi lịch phỏng vấn cho bài toán "${ctx.challengeTitle}"${cleanNote ? `: ${cleanNote}` : "."}`,
            link: `/company/challenges/${ctx.challengeId}/ranking`,
            dedupeKey: `interview-respond:${interviewId}:${nextStatus}:${now.getTime()}`,
        });
        scheduleDashboardInvalidation(after, ctx.studentUserId, ctx.companyId);

        return { id: interviewId, status: nextStatus, studentNote: cleanNote };
    });

    log.info({ interviewId, status: result.status }, "interview responded");
    return result;
}

/** Doanh nghiệp đổi giờ phỏng vấn (OWNER|RECRUITER); kiểm tra trùng lịch cùng ứng viên. */
export async function reschedule(
    actor: Actor,
    interviewId: string,
    newTime: RescheduleInterviewInput,
    clock?: Clock,
): Promise<InterviewSummary> {
    assertCompanyInterviewActor(actor);
    assertUuidOrNotFound(interviewId);
    const raw = newTime instanceof Date || typeof newTime === "string" ? { scheduledAt: newTime } : newTime;
    const input = rescheduleInterviewSchema.parse(raw);
    const now = clock?.now ?? new Date();
    if (input.scheduledAt.getTime() <= now.getTime()) {
        throw new AppError("VALIDATION", "Thời gian phỏng vấn mới phải ở tương lai", { scheduledAt: "Phải lớn hơn hiện tại" });
    }

    const updated = await withTx(async (tx, after) => {
        const ctx = await loadInterviewContext(tx, interviewId);
        if (!ctx) throw new AppError("NOT_FOUND", "Không tìm thấy lịch phỏng vấn");
        assertCompanyInterviewWriter(actor, ctx.companyId);

        await lockById(tx, schema.studentProfiles, ctx.studentId);
        const locked = await lockById(tx, schema.interviews, interviewId);
        if (!locked) throw new AppError("NOT_FOUND", "Không tìm thấy lịch phỏng vấn");
        if (!ACTIVE_INTERVIEW_STATUSES.includes(locked.status)) {
            throw new AppError("INVALID_TRANSITION", `Không thể đổi lịch phỏng vấn ở trạng thái ${locked.status}`);
        }

        const nextDuration = input.durationMinutes ?? locked.durationMinutes;
        const nextLocation = input.location ?? locked.location;
        await assertNoStudentConflict(tx, ctx.studentId, input.scheduledAt, nextDuration, interviewId);

        await tx
            .update(schema.interviews)
            .set({
                scheduledAt: input.scheduledAt,
                durationMinutes: nextDuration,
                location: nextLocation,
                status: "PROPOSED",
                studentNote: null,
                updatedAt: now,
            })
            .where(eq(schema.interviews.id, interviewId));

        await audit(tx, {
            actorId: actor.id,
            action: "interview.reschedule",
            entityType: "interview",
            entityId: interviewId,
            before: { scheduledAt: locked.scheduledAt.toISOString(), durationMinutes: locked.durationMinutes, location: locked.location, status: locked.status },
            after: { scheduledAt: input.scheduledAt.toISOString(), durationMinutes: nextDuration, location: nextLocation, status: "PROPOSED" },
            requestId: actor.requestId,
        });
        await notify(tx, after, {
            userId: ctx.studentUserId,
            type: "INTERVIEW",
            title: "Lịch phỏng vấn đã được cập nhật",
            body: `Lịch phỏng vấn cho bài toán "${ctx.challengeTitle}" đã đổi sang ${input.scheduledAt.toISOString()}. Vui lòng xác nhận.`,
            link: "/student/interviews",
            dedupeKey: `interview-reschedule:${interviewId}:${input.scheduledAt.getTime()}`,
        });
        scheduleDashboardInvalidation(after, ctx.studentUserId, ctx.companyId);

        return {
            id: interviewId,
            applicationId: locked.applicationId,
            scheduledAt: input.scheduledAt,
            durationMinutes: nextDuration,
            location: nextLocation,
            status: "PROPOSED" as const,
            studentNote: null,
        };
    });

    log.info({ interviewId }, "interview rescheduled");
    return updated;
}

/** Hủy lịch phỏng vấn (COMPANY OWNER|RECRUITER). */
export async function cancelInterview(
    actor: Actor,
    interviewId: string,
    reason?: string,
    clock?: Clock,
): Promise<{ id: string; status: "CANCELLED" }> {
    assertCompanyInterviewActor(actor);
    assertUuidOrNotFound(interviewId);
    const now = clock?.now ?? new Date();
    const cleanReason = reason?.trim() || null;

    await withTx(async (tx, after) => {
        const locked = await lockById(tx, schema.interviews, interviewId);
        if (!locked) throw new AppError("NOT_FOUND", "Không tìm thấy lịch phỏng vấn");
        const ctx = await loadInterviewContext(tx, interviewId);
        if (!ctx) throw new AppError("NOT_FOUND", "Không tìm thấy lịch phỏng vấn");
        assertCompanyInterviewWriter(actor, ctx.companyId);

        if (!ACTIVE_INTERVIEW_STATUSES.includes(locked.status)) {
            throw new AppError("INVALID_TRANSITION", `Không thể hủy lịch phỏng vấn ở trạng thái ${locked.status}`);
        }

        await tx
            .update(schema.interviews)
            .set({ status: "CANCELLED", updatedAt: now })
            .where(eq(schema.interviews.id, interviewId));

        await audit(tx, {
            actorId: actor.id,
            action: "interview.cancel",
            entityType: "interview",
            entityId: interviewId,
            before: { status: locked.status },
            after: { status: "CANCELLED", reason: cleanReason },
            requestId: actor.requestId,
        });
        await notify(tx, after, {
            userId: ctx.studentUserId,
            type: "INTERVIEW",
            title: "Lịch phỏng vấn đã bị hủy",
            body: `Lịch phỏng vấn cho bài toán "${ctx.challengeTitle}" đã bị hủy${cleanReason ? `: ${cleanReason}` : "."}`,
            link: "/student/interviews",
            dedupeKey: `interview-cancel:${interviewId}`,
        });
        scheduleDashboardInvalidation(after, ctx.studentUserId, ctx.companyId);
    });

    log.info({ interviewId }, "interview cancelled");
    return { id: interviewId, status: "CANCELLED" };
}

/** Đánh dấu buổi phỏng vấn đã hoàn thành (COMPANY OWNER|RECRUITER). */
export async function markDone(
    actor: Actor,
    interviewId: string,
    clock?: Clock,
): Promise<{ id: string; status: "DONE" }> {
    assertCompanyInterviewActor(actor);
    assertUuidOrNotFound(interviewId);
    const now = clock?.now ?? new Date();

    await withTx(async (tx, after) => {
        const locked = await lockById(tx, schema.interviews, interviewId);
        if (!locked) throw new AppError("NOT_FOUND", "Không tìm thấy lịch phỏng vấn");
        const ctx = await loadInterviewContext(tx, interviewId);
        if (!ctx) throw new AppError("NOT_FOUND", "Không tìm thấy lịch phỏng vấn");
        assertCompanyInterviewWriter(actor, ctx.companyId);

        if (!ACTIVE_INTERVIEW_STATUSES.includes(locked.status)) {
            throw new AppError("INVALID_TRANSITION", `Không thể hoàn tất lịch phỏng vấn ở trạng thái ${locked.status}`);
        }

        await tx
            .update(schema.interviews)
            .set({ status: "DONE", updatedAt: now })
            .where(eq(schema.interviews.id, interviewId));

        await audit(tx, {
            actorId: actor.id,
            action: "interview.done",
            entityType: "interview",
            entityId: interviewId,
            before: { status: locked.status },
            after: { status: "DONE" },
            requestId: actor.requestId,
        });
        await notify(tx, after, {
            userId: ctx.studentUserId,
            type: "INTERVIEW",
            title: "Hoàn tất phỏng vấn",
            body: `Buổi phỏng vấn cho bài toán "${ctx.challengeTitle}" đã được ghi nhận hoàn tất.`,
            link: "/student/interviews",
            dedupeKey: `interview-done:${interviewId}`,
        });
        scheduleDashboardInvalidation(after, ctx.studentUserId, ctx.companyId);
    });

    log.info({ interviewId }, "interview marked done");
    return { id: interviewId, status: "DONE" };
}

/** Danh sách lịch phỏng vấn của sinh viên (mặc định chỉ lịch sắp tới). */
export async function listInterviewsForStudent(
    actor: Actor,
    opts: { upcomingOnly?: boolean; status?: InterviewStatus; clock?: Clock } = {},
) {
    const studentId = assertStudentInterviewActor(actor);
    const upcomingOnly = opts.upcomingOnly ?? true;
    const now = opts.clock?.now ?? new Date();

    const conds = [eq(schema.applications.studentId, studentId)];
    if (opts.status) conds.push(eq(schema.interviews.status, opts.status));
    if (upcomingOnly) {
        conds.push(inArray(schema.interviews.status, ACTIVE_INTERVIEW_STATUSES), gte(schema.interviews.scheduledAt, now));
    }

    return db
        .select({
            id: schema.interviews.id,
            applicationId: schema.interviews.applicationId,
            challengeId: schema.challenges.id,
            challengeTitle: schema.challenges.title,
            companyId: schema.companies.id,
            companyName: schema.companies.name,
            scheduledAt: schema.interviews.scheduledAt,
            durationMinutes: schema.interviews.durationMinutes,
            location: schema.interviews.location,
            status: schema.interviews.status,
            studentNote: schema.interviews.studentNote,
            createdAt: schema.interviews.createdAt,
        })
        .from(schema.interviews)
        .innerJoin(schema.applications, eq(schema.interviews.applicationId, schema.applications.id))
        .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
        .innerJoin(schema.companies, eq(schema.challenges.companyId, schema.companies.id))
        .where(and(...conds))
        .orderBy(upcomingOnly ? asc(schema.interviews.scheduledAt) : desc(schema.interviews.scheduledAt));
}

/** Danh sách lịch phỏng vấn của doanh nghiệp (mặc định chỉ lịch sắp tới). */
export async function listInterviewsForCompany(
    actor: Actor,
    opts: { companyId?: string; challengeId?: string; upcomingOnly?: boolean; status?: InterviewStatus; clock?: Clock } = {},
) {
    const companyId = resolveCompanyIdForInterviews(actor, opts.companyId);
    const upcomingOnly = opts.upcomingOnly ?? true;
    const now = opts.clock?.now ?? new Date();

    const conds = [eq(schema.challenges.companyId, companyId)];
    if (opts.challengeId) {
        assertUuidOrNotFound(opts.challengeId, "Không tìm thấy bài toán");
        conds.push(eq(schema.challenges.id, opts.challengeId));
    }
    if (opts.status) conds.push(eq(schema.interviews.status, opts.status));
    if (upcomingOnly) {
        conds.push(inArray(schema.interviews.status, ACTIVE_INTERVIEW_STATUSES), gte(schema.interviews.scheduledAt, now));
    }

    return db
        .select({
            id: schema.interviews.id,
            applicationId: schema.interviews.applicationId,
            challengeId: schema.challenges.id,
            challengeTitle: schema.challenges.title,
            studentId: schema.studentProfiles.id,
            studentName: schema.users.name,
            studentCode: schema.studentProfiles.studentCode,
            scheduledAt: schema.interviews.scheduledAt,
            durationMinutes: schema.interviews.durationMinutes,
            location: schema.interviews.location,
            status: schema.interviews.status,
            studentNote: schema.interviews.studentNote,
            createdAt: schema.interviews.createdAt,
        })
        .from(schema.interviews)
        .innerJoin(schema.applications, eq(schema.interviews.applicationId, schema.applications.id))
        .innerJoin(schema.challenges, eq(schema.applications.challengeId, schema.challenges.id))
        .innerJoin(schema.studentProfiles, eq(schema.applications.studentId, schema.studentProfiles.id))
        .innerJoin(schema.users, eq(schema.studentProfiles.userId, schema.users.id))
        .where(and(...conds))
        .orderBy(upcomingOnly ? asc(schema.interviews.scheduledAt) : desc(schema.interviews.scheduledAt));
}
