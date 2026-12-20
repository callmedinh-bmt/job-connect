import { and, asc, eq, inArray, isNotNull, lte, or } from "drizzle-orm";
import { db, schema, type Tx } from "@/lib/db";
import { addDays } from "@/lib/datetime";
import { newId } from "@/lib/ids";
import { moduleLogger } from "@/lib/logger";
import { enqueue } from "@/lib/queue";
import type { Actor } from "@/lib/session";
import type { ChallengeStatus, NotificationType } from "../common/enums";
import { AppError } from "../common/errors";
import { getSetting } from "../common/settings";
import { assertChallengeTransition } from "../common/state-machine";
import {
    audit,
    invalidatePublicCache,
    lockById,
    notify,
    recordApplicationStatus,
    withTx,
    type AfterCommit,
} from "../common/tx";
import type { Clock } from "../common/types";
import type { ChallengeDraftInput, ReviewDecisionInput } from "./dto";
import { reviewDecisionSchema } from "./dto";
import {
    buildChallengeInsertValues,
    buildChallengeUpdateValues,
    challengeRowToDraftInput,
    type ChallengeRow,
} from "./mapper";
import {
    assertUuidOrNotFound,
    canViewChallenge,
    ensureCompanyEligible,
    PUBLIC_CHALLENGE_STATUSES,
    requireChallengeCompanyMember,
    requireCompanyRole,
    requireCompanyWriter,
    requireSchoolStaff,
} from "./policy";
import { getChallengeDetail, listPublicChallenges } from "./queries";
import { validateForSubmission } from "./validation";

const log = moduleLogger("challenge");

const EDITABLE_STATUSES: ReadonlySet<ChallengeStatus> = new Set(["DRAFT", "CHANGES_REQUESTED"]);

const MANUAL_TRANSITIONS: Readonly<Partial<Record<ChallengeStatus, ChallengeStatus>>> = {
    OPEN: "SCREENING",
    SCREENING: "IN_PROGRESS",
    IN_PROGRESS: "GRADING",
};

const REVIEW_STATUS_MAP = {
    APPROVE: { status: "APPROVED", notifType: "CHALLENGE_APPROVED", label: "được duyệt" },
    REQUEST_CHANGES: { status: "CHANGES_REQUESTED", notifType: "CHALLENGE_CHANGES_REQUESTED", label: "yêu cầu chỉnh sửa" },
    REJECT: { status: "REJECTED", notifType: "CHALLENGE_REJECTED", label: "bị từ chối" },
} as const satisfies Record<ReviewDecisionInput["decision"], { status: ChallengeStatus; notifType: NotificationType; label: string }>;

async function insertSkillsAndCriteria(
    tx: Tx,
    challengeId: string,
    skillsInput: ChallengeDraftInput["skills"],
    criteriaInput: ChallengeDraftInput["criteria"],
): Promise<void> {
    if (skillsInput && skillsInput.length > 0) {
        await tx.insert(schema.challengeSkills).values(
            skillsInput.map((s) => ({
                id: newId(),
                challengeId,
                skillId: s.skillId,
                kind: s.kind,
                level: s.level,
            })),
        );
    }
    if (criteriaInput && criteriaInput.length > 0) {
        await tx.insert(schema.challengeCriteria).values(
            criteriaInput.map((c, idx) => ({
                id: newId(),
                challengeId,
                position: idx + 1,
                name: c.name,
                description: c.description ?? "",
                category: c.category ?? "Chung",
                weight: c.weight,
            })),
        );
    }
}

async function loadSkillsAndCriteria(tx: Tx, challengeId: string) {
    const [skills, criteria] = await Promise.all([
        tx.select().from(schema.challengeSkills).where(eq(schema.challengeSkills.challengeId, challengeId)),
        tx
            .select()
            .from(schema.challengeCriteria)
            .where(eq(schema.challengeCriteria.challengeId, challengeId))
            .orderBy(asc(schema.challengeCriteria.position)),
    ]);
    return { skills, criteria };
}

async function closeOpenApplicationsOnCancel(
    tx: Tx,
    after: AfterCommit,
    challenge: ChallengeRow,
    actorId: string,
    reason: string,
    now: Date,
): Promise<void> {
    const openApps = await tx
        .select({
            id: schema.applications.id,
            status: schema.applications.status,
            studentId: schema.applications.studentId,
        })
        .from(schema.applications)
        .where(and(eq(schema.applications.challengeId, challenge.id), inArray(schema.applications.status, ["APPLIED", "SHORTLISTED"])))
        .orderBy(asc(schema.applications.id))
        .for("update");

    if (openApps.length === 0) return;

    const studentRows = await tx
        .select({ id: schema.studentProfiles.id, userId: schema.studentProfiles.userId })
        .from(schema.studentProfiles)
        .where(inArray(schema.studentProfiles.id, openApps.map((a) => a.studentId)));
    const userByStudent = new Map(studentRows.map((s) => [s.id, s.userId]));

    const statusReason = `Bài toán đã bị hủy: ${reason}`;
    await tx
        .update(schema.applications)
        .set({ status: "REJECTED", statusReason, decidedAt: now, updatedAt: now })
        .where(inArray(schema.applications.id, openApps.map((a) => a.id)));

    for (const app of openApps) {
        await recordApplicationStatus(tx, app.id, app.status, "REJECTED", actorId, statusReason);
        const userId = userByStudent.get(app.studentId);
        if (userId) {
            await notify(tx, after, {
                userId,
                type: "APPLICATION_STATUS",
                title: `Bài toán "${challenge.title}" đã bị hủy`,
                body: statusReason,
                link: `/student/applications/${app.id}`,
            });
        }
    }
}

async function forfeitShortlistedApps(
    tx: Tx,
    after: AfterCommit,
    challenge: ChallengeRow,
    actorId: string | null,
    reason: string,
    now: Date,
): Promise<number> {
    const shortlisted = await tx
        .select({ id: schema.applications.id, studentId: schema.applications.studentId })
        .from(schema.applications)
        .where(and(eq(schema.applications.challengeId, challenge.id), eq(schema.applications.status, "SHORTLISTED")))
        .orderBy(asc(schema.applications.id))
        .for("update");

    if (shortlisted.length === 0) return 0;

    const studentRows = await tx
        .select({ id: schema.studentProfiles.id, userId: schema.studentProfiles.userId })
        .from(schema.studentProfiles)
        .where(inArray(schema.studentProfiles.id, shortlisted.map((a) => a.studentId)));
    const userByStudent = new Map(studentRows.map((s) => [s.id, s.userId]));

    await tx
        .update(schema.applications)
        .set({ status: "FORFEITED", statusReason: reason, decidedAt: now, updatedAt: now })
        .where(inArray(schema.applications.id, shortlisted.map((a) => a.id)));

    for (const app of shortlisted) {
        await recordApplicationStatus(tx, app.id, "SHORTLISTED", "FORFEITED", actorId, reason);
        const userId = userByStudent.get(app.studentId);
        if (userId) {
            await notify(tx, after, {
                userId,
                type: "APPLICATION_STATUS",
                title: `Quá hạn nộp bài cho "${challenge.title}"`,
                body: reason,
                link: `/student/applications/${app.id}`,
            });
        }
    }

    return shortlisted.length;
}

/** Tạo bản nháp (DRAFT). Mọi trường tùy chọn, lưu thô. Trả id. */
export async function createChallenge(actor: Actor, input: ChallengeDraftInput): Promise<{ id: string }> {
    const companyId = requireCompanyWriter(actor);
    const now = new Date();
    log.info({ actorId: actor.id, companyId }, "createChallenge start");

    const id = await withTx(async (tx) => {
        await ensureCompanyEligible(tx, companyId, now);
        const values = buildChallengeInsertValues(companyId, actor.id, input, now);
        await tx.insert(schema.challenges).values(values);
        await insertSkillsAndCriteria(tx, values.id, input.skills, input.criteria);
        await audit(tx, {
            actorId: actor.id,
            action: "challenge.create",
            entityType: "challenge",
            entityId: values.id,
            after: { status: "DRAFT", title: values.title },
            requestId: actor.requestId,
        });
        return values.id;
    });

    log.info({ actorId: actor.id, challengeId: id }, "createChallenge done");
    return { id };
}

/** Chỉ khi DRAFT hoặc CHANGES_REQUESTED. Thay toàn bộ skills/criteria nếu có trong input. expectedVersion lệch → CONFLICT (khóa lạc quan). Tăng version. */
export async function updateChallenge(
    actor: Actor,
    id: string,
    input: ChallengeDraftInput,
    expectedVersion?: number,
): Promise<{ version: number }> {
    requireCompanyRole(actor);
    assertUuidOrNotFound(id);
    const now = new Date();

    return withTx(async (tx, after) => {
        const ch = await lockById(tx, schema.challenges, id);
        if (!ch) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
        requireChallengeCompanyMember(actor, ch.companyId, { writable: true });

        if (!EDITABLE_STATUSES.has(ch.status)) {
            throw new AppError("INVALID_TRANSITION", `Không thể chỉnh sửa bài toán ở trạng thái ${ch.status}`);
        }
        if (expectedVersion !== undefined && ch.version !== expectedVersion) {
            throw new AppError("CONFLICT", "Bài toán đã được cập nhật bởi người khác, vui lòng tải lại");
        }

        const patch = buildChallengeUpdateValues(ch, input, now);
        if (typeof patch.title === "string") patch.title = patch.title.trim();
        const nextVersion = ch.version + 1;

        await tx.update(schema.challenges).set(patch).where(eq(schema.challenges.id, id));
        if (input.skills !== undefined) {
            await tx.delete(schema.challengeSkills).where(eq(schema.challengeSkills.challengeId, id));
            await insertSkillsAndCriteria(tx, id, input.skills, undefined);
        }
        if (input.criteria !== undefined) {
            await tx.delete(schema.challengeCriteria).where(eq(schema.challengeCriteria.challengeId, id));
            await insertSkillsAndCriteria(tx, id, undefined, input.criteria);
        }

        await audit(tx, {
            actorId: actor.id,
            action: "challenge.update",
            entityType: "challenge",
            entityId: id,
            before: { version: ch.version, title: ch.title },
            after: { version: nextVersion, title: patch.title ?? ch.title },
            requestId: actor.requestId,
        });
        after.push(() => invalidatePublicCache());
        return { version: nextVersion };
    });
}

/**
 * DRAFT|CHANGES_REQUESTED → PENDING_REVIEW. Chạy validateForSubmission với giới hạn giờ từ settings "challenge.maxEstimatedHours";
 * có lỗi → AppError VALIDATION kèm fields. Lưu challenge_snapshots (version hiện tại) để nhà trường so sánh. Thông báo cho mọi SCHOOL.
 */
export async function submitForReview(actor: Actor, id: string, clock?: Clock): Promise<void> {
    requireCompanyRole(actor);
    assertUuidOrNotFound(id);
    const now = clock?.now ?? new Date();
    const maxEstimatedHours = await getSetting("challenge.maxEstimatedHours");
    log.info({ actorId: actor.id, challengeId: id }, "submitForReview start");

    await withTx(async (tx, after) => {
        const ch = await lockById(tx, schema.challenges, id);
        if (!ch) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
        requireChallengeCompanyMember(actor, ch.companyId, { writable: true });
        await ensureCompanyEligible(tx, ch.companyId, now);
        assertChallengeTransition(ch.status, "PENDING_REVIEW");

        const { skills, criteria } = await loadSkillsAndCriteria(tx, id);
        const draft = challengeRowToDraftInput(ch, skills, criteria);
        const fieldErrors = validateForSubmission(draft, { maxEstimatedHours });
        if (Object.keys(fieldErrors).length > 0) {
            throw new AppError("VALIDATION", "Bài toán chưa đủ điều kiện gửi duyệt", fieldErrors);
        }

        await tx
            .update(schema.challenges)
            .set({ status: "PENDING_REVIEW", updatedAt: now })
            .where(eq(schema.challenges.id, id));

        const snapshotData = { ...draft, id: ch.id, companyId: ch.companyId, status: "PENDING_REVIEW", version: ch.version };
        await tx
            .insert(schema.challengeSnapshots)
            .values({ id: newId(), challengeId: id, version: ch.version, data: snapshotData })
            .onConflictDoUpdate({
                target: [schema.challengeSnapshots.challengeId, schema.challengeSnapshots.version],
                set: { data: snapshotData },
            });

        await audit(tx, {
            actorId: actor.id,
            action: "challenge.submit",
            entityType: "challenge",
            entityId: id,
            before: { status: ch.status },
            after: { status: "PENDING_REVIEW", version: ch.version },
            requestId: actor.requestId,
        });

        const schoolUsers = await tx
            .select({ id: schema.users.id })
            .from(schema.users)
            .where(and(eq(schema.users.role, "SCHOOL"), eq(schema.users.status, "ACTIVE")));

        for (const staff of schoolUsers) {
            await notify(tx, after, {
                userId: staff.id,
                type: "CHALLENGE_SUBMITTED",
                title: `Bài toán mới chờ duyệt: ${ch.title}`,
                body: "Doanh nghiệp vừa gửi một bài toán cần nhà trường xem xét.",
                link: `/school/challenges/${id}`,
            });
        }
    });

    log.info({ actorId: actor.id, challengeId: id }, "submitForReview done");
}

/** Hủy từ DRAFT..IN_PROGRESS, bắt buộc reason. Đơn đang mở (APPLIED/SHORTLISTED) → REJECTED với lý do "Bài toán đã bị hủy"; thông báo sinh viên. */
export async function cancelChallenge(actor: Actor, id: string, reason: string): Promise<void> {
    requireCompanyRole(actor);
    assertUuidOrNotFound(id);
    const trimmedReason = typeof reason === "string" ? reason.trim() : "";
    if (!trimmedReason) {
        throw new AppError("VALIDATION", "Bắt buộc nhập lý do hủy bài toán", { reason: "Bắt buộc nhập lý do" });
    }
    const now = new Date();
    log.info({ actorId: actor.id, challengeId: id }, "cancelChallenge start");

    await withTx(async (tx, after) => {
        const ch = await lockById(tx, schema.challenges, id);
        if (!ch) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
        requireChallengeCompanyMember(actor, ch.companyId, { writable: true });
        assertChallengeTransition(ch.status, "CANCELLED", trimmedReason);

        await tx
            .update(schema.challenges)
            .set({ status: "CANCELLED", cancelReason: trimmedReason, updatedAt: now })
            .where(eq(schema.challenges.id, id));

        await closeOpenApplicationsOnCancel(tx, after, ch, actor.id, trimmedReason, now);
        await audit(tx, {
            actorId: actor.id,
            action: "challenge.cancel",
            entityType: "challenge",
            entityId: id,
            before: { status: ch.status },
            after: { status: "CANCELLED", cancelReason: trimmedReason },
            requestId: actor.requestId,
        });
        after.push(() => invalidatePublicCache());
    });
}

/** Nhân bản thành DRAFT mới (title thêm " (bản sao)"), giữ skills và criteria, bỏ mốc thời gian. */
export async function cloneChallenge(actor: Actor, id: string): Promise<{ id: string }> {
    requireCompanyRole(actor);
    assertUuidOrNotFound(id);
    const now = new Date();

    return withTx(async (tx) => {
        const [ch] = await tx.select().from(schema.challenges).where(eq(schema.challenges.id, id)).limit(1);
        if (!ch) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
        requireChallengeCompanyMember(actor, ch.companyId, { writable: true });

        const { skills, criteria } = await loadSkillsAndCriteria(tx, id);
        const cloneId = newId();
        const cloneTitle = `${ch.title} (bản sao)`;

        await tx.insert(schema.challenges).values({
            id: cloneId,
            companyId: ch.companyId,
            createdBy: actor.id,
            status: "DRAFT",
            title: cloneTitle,
            summary: ch.summary,
            field: ch.field,
            position: ch.position,
            workMode: ch.workMode,
            location: ch.location,
            context: ch.context,
            problem: ch.problem,
            requirements: ch.requirements,
            deliverables: ch.deliverables,
            benefitType: ch.benefitType,
            benefitMin: ch.benefitMin,
            benefitMax: ch.benefitMax,
            benefitsText: ch.benefitsText,
            ipOwnership: ch.ipOwnership,
            ipTermsText: ch.ipTermsText,
            ipTermsVersion: ch.ipTermsVersion,
            estimatedHours: ch.estimatedHours,
            candidateSlots: ch.candidateSlots,
            positions: ch.positions,
            opensAt: null,
            applyDeadline: null,
            workStartsAt: null,
            submitDeadline: null,
            resultsDueAt: null,
            resultsPublishedAt: null,
            gpaFilterEnabled: ch.gpaFilterEnabled,
            minGpa: ch.minGpa,
            targetYears: ch.targetYears,
            targetMajorIds: ch.targetMajorIds,
            hoursPerWeek: ch.hoursPerWeek,
            cancelReason: null,
            criteriaLockedAt: null,
            contentHash: ch.contentHash,
            version: 1,
            createdAt: now,
            updatedAt: now,
        });

        await insertSkillsAndCriteria(
            tx,
            cloneId,
            skills.map((s) => ({ skillId: s.skillId, kind: s.kind, level: s.level })),
            criteria.map((c) => ({ name: c.name, description: c.description, category: c.category, weight: c.weight })),
        );

        await audit(tx, {
            actorId: actor.id,
            action: "challenge.clone",
            entityType: "challenge",
            entityId: cloneId,
            after: { sourceId: id, title: cloneTitle },
            requestId: actor.requestId,
        });
        return { id: cloneId };
    });
}

/**
 * Nhà trường duyệt. Chỉ từ PENDING_REVIEW. APPROVE → APPROVED và đặt criteriaLockedAt (khóa tiêu chí vĩnh viễn, DB trigger chặn sửa);
 * REQUEST_CHANGES → CHANGES_REQUESTED; REJECT → REJECTED. reason bắt buộc. Ghi challenge_reviews, audit, thông báo cho người tạo.
 */
export async function decideReview(actor: Actor, id: string, input: ReviewDecisionInput): Promise<void> {
    requireSchoolStaff(actor);
    assertUuidOrNotFound(id);

    const parsed = reviewDecisionSchema.safeParse(input);
    if (!parsed.success) {
        throw new AppError("VALIDATION", "Dữ liệu duyệt bài toán không hợp lệ", { reason: "Bắt buộc nhập lý do" });
    }
    const { decision, reason, checklist, sectionComments } = parsed.data;
    const outcome = REVIEW_STATUS_MAP[decision];
    const now = new Date();
    log.info({ actorId: actor.id, challengeId: id, decision }, "decideReview start");

    await withTx(async (tx, after) => {
        const ch = await lockById(tx, schema.challenges, id);
        if (!ch) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
        assertChallengeTransition(ch.status, outcome.status);

        await tx
            .update(schema.challenges)
            .set({
                status: outcome.status,
                criteriaLockedAt: decision === "APPROVE" ? now : ch.criteriaLockedAt,
                updatedAt: now,
            })
            .where(eq(schema.challenges.id, id));

        await tx.insert(schema.challengeReviews).values({
            id: newId(),
            challengeId: id,
            reviewerId: actor.id,
            decision,
            reason,
            checklist,
            sectionComments,
            version: ch.version,
            createdAt: now,
            updatedAt: now,
        });

        await audit(tx, {
            actorId: actor.id,
            action: `challenge.review.${decision.toLowerCase()}`,
            entityType: "challenge",
            entityId: id,
            before: { status: ch.status },
            after: { status: outcome.status, reason },
            requestId: actor.requestId,
        });

        await notify(tx, after, {
            userId: ch.createdBy,
            type: outcome.notifType,
            title: `Bài toán "${ch.title}" đã ${outcome.label}`,
            body: reason,
            link: `/company/challenges/${id}`,
        });
    });
}

/**
 * Chuyển bước thủ công của doanh nghiệp: OPEN→SCREENING (đóng nhận đơn sớm), SCREENING→IN_PROGRESS (bắt đầu làm bài, cần ≥1 đơn SHORTLISTED),
 * IN_PROGRESS→GRADING (đóng nộp sớm; đơn SHORTLISTED chưa nộp → FORFEITED). Bước khác → INVALID_TRANSITION.
 */
export async function advanceChallenge(actor: Actor, id: string, to: ChallengeStatus, clock?: Clock): Promise<void> {
    requireCompanyRole(actor);
    assertUuidOrNotFound(id);
    const now = clock?.now ?? new Date();
    const deadlineDays = to === "GRADING" ? await getSetting("results.deadlineDays") : 0;

    await withTx(async (tx, after) => {
        const ch = await lockById(tx, schema.challenges, id);
        if (!ch) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
        requireChallengeCompanyMember(actor, ch.companyId, { writable: true });

        if (MANUAL_TRANSITIONS[ch.status] !== to) {
            throw new AppError("INVALID_TRANSITION", `Không thể chuyển thủ công từ ${ch.status} sang ${to}`);
        }

        if (to === "IN_PROGRESS") {
            const [shortlisted] = await tx
                .select({ id: schema.applications.id })
                .from(schema.applications)
                .where(and(eq(schema.applications.challengeId, id), eq(schema.applications.status, "SHORTLISTED")))
                .limit(1);
            if (!shortlisted) {
                throw new AppError("INVALID_TRANSITION", "Cần ít nhất một ứng viên vào vòng làm bài trước khi bắt đầu");
            }
        }

        let resultsDueAt = ch.resultsDueAt;
        if (to === "GRADING") {
            await forfeitShortlistedApps(tx, after, ch, actor.id, "Doanh nghiệp đóng nhận bài sớm", now);
            resultsDueAt = addDays(now, deadlineDays);
        }

        await tx
            .update(schema.challenges)
            .set({ status: to, resultsDueAt, updatedAt: now })
            .where(eq(schema.challenges.id, id));

        await audit(tx, {
            actorId: actor.id,
            action: "challenge.advance",
            entityType: "challenge",
            entityId: id,
            before: { status: ch.status },
            after: { status: to },
            requestId: actor.requestId,
        });
        after.push(() => invalidatePublicCache());
    });
}

async function applyScheduledTransitionForRow(
    tx: Tx,
    after: AfterCommit,
    ch: ChallengeRow,
    now: Date,
    deadlineDays: number,
    counts: { opened: number; screening: number; started: number; grading: number; forfeited: number },
): Promise<void> {
    let status = ch.status;

    if (status === "APPROVED" && ch.opensAt && ch.opensAt <= now) {
        await tx.update(schema.challenges).set({ status: "OPEN", updatedAt: now }).where(eq(schema.challenges.id, ch.id));
        await audit(tx, { actorId: null, action: "challenge.scheduled_transition", entityType: "challenge", entityId: ch.id, before: { status }, after: { status: "OPEN" } });
        after.push(() => enqueue("embed.challenge", { challengeId: ch.id }, { jobId: `embed_challenge_${ch.id}_v${ch.version}` }));
        status = "OPEN";
        counts.opened++;
    }

    if (status === "OPEN" && ch.applyDeadline && ch.applyDeadline <= now) {
        await tx.update(schema.challenges).set({ status: "SCREENING", updatedAt: now }).where(eq(schema.challenges.id, ch.id));
        await audit(tx, { actorId: null, action: "challenge.scheduled_transition", entityType: "challenge", entityId: ch.id, before: { status }, after: { status: "SCREENING" } });
        status = "SCREENING";
        counts.screening++;
    }

    if (status === "SCREENING" && ch.workStartsAt && ch.workStartsAt <= now) {
        const [hasShortlisted] = await tx
            .select({ id: schema.applications.id })
            .from(schema.applications)
            .where(and(eq(schema.applications.challengeId, ch.id), eq(schema.applications.status, "SHORTLISTED")))
            .limit(1);
        if (!hasShortlisted) return;

        await tx.update(schema.challenges).set({ status: "IN_PROGRESS", updatedAt: now }).where(eq(schema.challenges.id, ch.id));
        await audit(tx, { actorId: null, action: "challenge.scheduled_transition", entityType: "challenge", entityId: ch.id, before: { status }, after: { status: "IN_PROGRESS" } });
        status = "IN_PROGRESS";
        counts.started++;
    }

    if (status === "IN_PROGRESS" && ch.submitDeadline && ch.submitDeadline <= now) {
        const forfeited = await forfeitShortlistedApps(tx, after, ch, null, "Quá hạn nộp bài", now);
        const resultsDueAt = addDays(ch.submitDeadline, deadlineDays);
        await tx.update(schema.challenges).set({ status: "GRADING", resultsDueAt, updatedAt: now }).where(eq(schema.challenges.id, ch.id));
        await audit(tx, { actorId: null, action: "challenge.scheduled_transition", entityType: "challenge", entityId: ch.id, before: { status }, after: { status: "GRADING", resultsDueAt: resultsDueAt.toISOString() } });
        counts.grading++;
        counts.forfeited += forfeited;
    }
}

/**
 * Dành cho scheduler (không có actor): APPROVED→OPEN khi opensAt<=now; OPEN→SCREENING khi applyDeadline<=now;
 * SCREENING→IN_PROGRESS khi workStartsAt<=now (nếu không có đơn SHORTLISTED nào thì giữ SCREENING đến khi doanh nghiệp xử lý);
 * IN_PROGRESS→GRADING khi submitDeadline<=now, đồng thời SHORTLISTED→FORFEITED, đặt resultsDueAt = submitDeadline + settings "results.deadlineDays" ngày.
 * Idempotent: chạy lại không đổi gì thêm. Trả số bài toán đã chuyển.
 */
export async function runScheduledTransitions(
    clock?: Clock,
): Promise<{ opened: number; screening: number; started: number; grading: number; forfeited: number }> {
    const now = clock?.now ?? new Date();
    const deadlineDays = await getSetting("results.deadlineDays");
    const counts = { opened: 0, screening: 0, started: 0, grading: 0, forfeited: 0 };

    await withTx(async (tx, after) => {
        const candidates = await tx
            .select()
            .from(schema.challenges)
            .where(
                or(
                    and(eq(schema.challenges.status, "APPROVED"), isNotNull(schema.challenges.opensAt), lte(schema.challenges.opensAt, now)),
                    and(eq(schema.challenges.status, "OPEN"), isNotNull(schema.challenges.applyDeadline), lte(schema.challenges.applyDeadline, now)),
                    and(eq(schema.challenges.status, "SCREENING"), isNotNull(schema.challenges.workStartsAt), lte(schema.challenges.workStartsAt, now)),
                    and(eq(schema.challenges.status, "IN_PROGRESS"), isNotNull(schema.challenges.submitDeadline), lte(schema.challenges.submitDeadline, now)),
                ),
            )
            .orderBy(asc(schema.challenges.id))
            .for("update");

        for (const ch of candidates) {
            await applyScheduledTransitionForRow(tx, after, ch, now, deadlineDays, counts);
        }

        if (counts.opened + counts.screening + counts.started + counts.grading > 0) {
            after.push(() => invalidatePublicCache());
        }
    });

    return counts;
}

export { listPublicChallenges, getChallengeDetail };

export async function askQuestion(actor: Actor, challengeId: string, question: string): Promise<{ id: string }> {
    assertUuidOrNotFound(challengeId);
    const trimmed = typeof question === "string" ? question.trim() : "";
    if (!trimmed) {
        throw new AppError("VALIDATION", "Nội dung câu hỏi không được để trống", { question: "Bắt buộc nhập câu hỏi" });
    }

    const [ch] = await db
        .select({ id: schema.challenges.id, status: schema.challenges.status, companyId: schema.challenges.companyId })
        .from(schema.challenges)
        .where(eq(schema.challenges.id, challengeId))
        .limit(1);

    if (!ch || !canViewChallenge(actor, ch)) {
        throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
    }
    if (!PUBLIC_CHALLENGE_STATUSES.has(ch.status)) {
        throw new AppError("INVALID_TRANSITION", "Chỉ có thể đặt câu hỏi khi bài toán đã mở");
    }

    const id = newId();
    await db.insert(schema.challengeQuestions).values({
        id,
        challengeId,
        askerId: actor.id,
        question: trimmed,
    });
    await invalidatePublicCache();
    return { id };
}

export async function answerQuestion(actor: Actor, questionId: string, answer: string): Promise<void> {
    requireCompanyRole(actor);
    assertUuidOrNotFound(questionId, "Không tìm thấy câu hỏi");
    const trimmed = typeof answer === "string" ? answer.trim() : "";
    if (!trimmed) {
        throw new AppError("VALIDATION", "Nội dung trả lời không được để trống", { answer: "Bắt buộc nhập câu trả lời" });
    }
    const now = new Date();

    await withTx(async (tx, after) => {
        const q = await lockById(tx, schema.challengeQuestions, questionId);
        if (!q) throw new AppError("NOT_FOUND", "Không tìm thấy câu hỏi");

        const [ch] = await tx
            .select({ id: schema.challenges.id, companyId: schema.challenges.companyId, title: schema.challenges.title })
            .from(schema.challenges)
            .where(eq(schema.challenges.id, q.challengeId))
            .limit(1);
        if (!ch) throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
        requireChallengeCompanyMember(actor, ch.companyId);

        await tx
            .update(schema.challengeQuestions)
            .set({ answer: trimmed, answeredBy: actor.id, answeredAt: now, updatedAt: now })
            .where(eq(schema.challengeQuestions.id, questionId));

        await audit(tx, {
            actorId: actor.id,
            action: "challenge.question.answer",
            entityType: "challenge_question",
            entityId: questionId,
            after: { challengeId: ch.id },
            requestId: actor.requestId,
        });

        await notify(tx, after, {
            userId: q.askerId,
            type: "CHALLENGE_STATUS",
            title: `Câu hỏi về "${ch.title}" đã được trả lời`,
            body: trimmed,
            link: `/challenges/${ch.id}`,
        });
        after.push(() => invalidatePublicCache());
    });
}

export async function toggleBookmark(actor: Actor, challengeId: string): Promise<{ bookmarked: boolean }> {
    assertUuidOrNotFound(challengeId);

    return withTx(async (tx) => {
        const [ch] = await tx
            .select({ id: schema.challenges.id, status: schema.challenges.status, companyId: schema.challenges.companyId })
            .from(schema.challenges)
            .where(eq(schema.challenges.id, challengeId))
            .limit(1);
        if (!ch || !canViewChallenge(actor, ch)) {
            throw new AppError("NOT_FOUND", "Không tìm thấy bài toán");
        }

        const deleted = await tx
            .delete(schema.bookmarks)
            .where(and(eq(schema.bookmarks.userId, actor.id), eq(schema.bookmarks.challengeId, challengeId)))
            .returning({ challengeId: schema.bookmarks.challengeId });

        if (deleted.length > 0) {
            return { bookmarked: false };
        }

        await tx
            .insert(schema.bookmarks)
            .values({ userId: actor.id, challengeId })
            .onConflictDoNothing();
        return { bookmarked: true };
    });
}
