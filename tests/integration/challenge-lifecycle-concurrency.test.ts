import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
    advanceChallenge,
    cancelChallenge,
    createChallenge,
    decideReview,
    runScheduledTransitions,
    updateChallenge,
} from "@/modules/challenge/service";
import { AppError } from "@/modules/common/errors";
import { setSetting } from "@/modules/common/settings";
import { makeApplication, makeChallenge, makeCompany, makeSchoolStaff, makeStudent, makeSubmission } from "./factories";
import {
    auditOf,
    DAY,
    expectCode,
    getApplication,
    getChallenge,
    historyOf,
    HOUR,
    notificationsOf,
    reviewsOf,
} from "./factories-challenge";

const BASE = new Date("2030-06-01T00:00:00.000Z").getTime();

describe("advanceChallenge (chuyển bước thủ công)", () => {
    it("OPEN -> SCREENING thành công và ghi audit_logs", async () => {
        const company = await makeCompany({ verified: true });
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "OPEN" });

        await advanceChallenge(company.recruiter, challenge.id, "SCREENING", { now: new Date(BASE) });
        expect((await getChallenge(challenge.id)).status).toBe("SCREENING");
        expect((await auditOf(challenge.id)).length).toBeGreaterThanOrEqual(1);
    });

    it("SCREENING -> IN_PROGRESS yêu cầu có ít nhất 1 đơn SHORTLISTED", async () => {
        const company = await makeCompany({ verified: true });
        const sv1 = await makeStudent();
        const sv2 = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "SCREENING" });

        // Chưa có đơn nào hoặc chỉ có đơn APPLIED -> bị chặn
        await makeApplication(challenge.id, sv1, "APPLIED");
        await expectCode(advanceChallenge(company.owner, challenge.id, "IN_PROGRESS", { now: new Date(BASE) }), "INVALID_TRANSITION", "VALIDATION");
        expect((await getChallenge(challenge.id)).status).toBe("SCREENING");

        // Có 1 đơn SHORTLISTED -> cho phép chuyển sang IN_PROGRESS
        await makeApplication(challenge.id, sv2, "SHORTLISTED");
        await advanceChallenge(company.owner, challenge.id, "IN_PROGRESS", { now: new Date(BASE) });
        expect((await getChallenge(challenge.id)).status).toBe("IN_PROGRESS");
    });

    it("IN_PROGRESS -> GRADING chuyển đơn SHORTLISTED chưa nộp sang FORFEITED, giữ nguyên SUBMITTED và đặt resultsDueAt", async () => {
        const company = await makeCompany({ verified: true });
        const svNoSubmit = await makeStudent();
        const svSubmitted = await makeStudent();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
            submitDeadline: new Date(BASE + 5 * DAY),
        });

        const appNoSubmit = await makeApplication(challenge.id, svNoSubmit, "SHORTLISTED");
        const appSubmitted = await makeApplication(challenge.id, svSubmitted, "SUBMITTED");
        await makeSubmission(appSubmitted.id);

        await advanceChallenge(company.owner, challenge.id, "GRADING", { now: new Date(BASE) });

        const chAfter = await getChallenge(challenge.id);
        expect(chAfter.status).toBe("GRADING");
        expect(chAfter.resultsDueAt).not.toBeNull();

        expect((await getApplication(appNoSubmit.id)).status).toBe("FORFEITED");
        expect((await historyOf(appNoSubmit.id)).some((h) => h.toStatus === "FORFEITED")).toBe(true);
        expect((await notificationsOf(svNoSubmit.id)).length).toBeGreaterThanOrEqual(1);

        expect((await getApplication(appSubmitted.id)).status).toBe("SUBMITTED");
    });

    it("chặn các bước không được phép chuyển thủ công và chặn sai quyền", async () => {
        const coA = await makeCompany({ verified: true });
        const coB = await makeCompany({ verified: true });
        const student = await makeStudent();
        const school = await makeSchoolStaff();

        const { challenge: chDraft } = await makeChallenge({ companyId: coA.companyId, createdBy: coA.owner.id, status: "DRAFT" });
        const { challenge: chApproved } = await makeChallenge({ companyId: coA.companyId, createdBy: coA.owner.id, status: "APPROVED" });
        const { challenge: chOpen } = await makeChallenge({ companyId: coA.companyId, createdBy: coA.owner.id, status: "OPEN" });
        const { challenge: chGrading } = await makeChallenge({ companyId: coA.companyId, createdBy: coA.owner.id, status: "GRADING" });

        await expectCode(advanceChallenge(coA.owner, chDraft.id, "OPEN"), "INVALID_TRANSITION");
        await expectCode(advanceChallenge(coA.owner, chApproved.id, "OPEN"), "INVALID_TRANSITION");
        await expectCode(advanceChallenge(coA.owner, chOpen.id, "IN_PROGRESS"), "INVALID_TRANSITION");
        await expectCode(advanceChallenge(coA.owner, chGrading.id, "CLOSED"), "INVALID_TRANSITION");

        await expectCode(advanceChallenge(coA.reviewer, chOpen.id, "SCREENING"), "FORBIDDEN");
        await expectCode(advanceChallenge(coB.owner, chOpen.id, "SCREENING"), "NOT_FOUND");
        await expectCode(advanceChallenge(student, chOpen.id, "SCREENING"), "FORBIDDEN");
        await expectCode(advanceChallenge(school, chOpen.id, "SCREENING"), "FORBIDDEN");
    });
});

describe("runScheduledTransitions (chuyển trạng thái theo lịch & idempotent)", () => {
    it("chuyển đúng từng mốc thời gian, giữ SCREENING khi chưa có SHORTLISTED, đặt FORFEITED và resultsDueAt = submitDeadline + 14 ngày", async () => {
        const company = await makeCompany({ verified: true });
        const svShort1 = await makeStudent();
        const svShort2 = await makeStudent();
        const svSubmitted = await makeStudent();
        const svAppliedOnly = await makeStudent();

        const submitDeadline = new Date(BASE - HOUR);

        // 1. APPROVED tới giờ mở -> OPEN; APPROVED chưa tới giờ -> giữ APPROVED
        const { challenge: chToOpen } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "APPROVED",
            opensAt: new Date(BASE),
            applyDeadline: new Date(BASE + 2 * DAY),
            workStartsAt: new Date(BASE + 3 * DAY),
            submitDeadline: new Date(BASE + 10 * DAY),
        });
        const { challenge: chNotYetOpen } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "APPROVED",
            opensAt: new Date(BASE + 1),
            applyDeadline: new Date(BASE + 2 * DAY),
            workStartsAt: new Date(BASE + 3 * DAY),
            submitDeadline: new Date(BASE + 10 * DAY),
        });

        // 2. OPEN quá applyDeadline -> SCREENING
        const { challenge: chToScreen } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            opensAt: new Date(BASE - 5 * DAY),
            applyDeadline: new Date(BASE - 1000),
            workStartsAt: new Date(BASE + DAY),
            submitDeadline: new Date(BASE + 10 * DAY),
        });

        // 3a. SCREENING quá workStartsAt có SHORTLISTED -> IN_PROGRESS
        const { challenge: chToStart } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "SCREENING",
            opensAt: new Date(BASE - 5 * DAY),
            applyDeadline: new Date(BASE - 2 * DAY),
            workStartsAt: new Date(BASE),
            submitDeadline: new Date(BASE + 10 * DAY),
        });
        await makeApplication(chToStart.id, svShort1, "SHORTLISTED");

        // 3b. SCREENING quá workStartsAt KHÔNG có SHORTLISTED -> giữ nguyên SCREENING
        const { challenge: chStayScreening } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "SCREENING",
            opensAt: new Date(BASE - 5 * DAY),
            applyDeadline: new Date(BASE - 2 * DAY),
            workStartsAt: new Date(BASE - HOUR),
            submitDeadline: new Date(BASE + 10 * DAY),
        });
        await makeApplication(chStayScreening.id, svAppliedOnly, "APPLIED");

        // 4. IN_PROGRESS quá submitDeadline -> GRADING, SHORTLISTED -> FORFEITED, resultsDueAt = submitDeadline + 14 ngày
        const { challenge: chToGrade } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
            opensAt: new Date(BASE - 15 * DAY),
            applyDeadline: new Date(BASE - 12 * DAY),
            workStartsAt: new Date(BASE - 10 * DAY),
            submitDeadline,
        });
        const appForfeit = await makeApplication(chToGrade.id, svShort2, "SHORTLISTED");
        const appSub = await makeApplication(chToGrade.id, svSubmitted, "SUBMITTED");
        await makeSubmission(appSub.id);

        const res1 = await runScheduledTransitions({ now: new Date(BASE) });
        expect(res1).toEqual({ opened: 1, screening: 1, started: 1, grading: 1, forfeited: 1 });

        expect((await getChallenge(chToOpen.id)).status).toBe("OPEN");
        expect((await getChallenge(chNotYetOpen.id)).status).toBe("APPROVED");
        expect((await getChallenge(chToScreen.id)).status).toBe("SCREENING");
        expect((await getChallenge(chToStart.id)).status).toBe("IN_PROGRESS");
        expect((await getChallenge(chStayScreening.id)).status).toBe("SCREENING");

        const graded = await getChallenge(chToGrade.id);
        expect(graded.status).toBe("GRADING");
        expect(graded.resultsDueAt?.getTime()).toBe(submitDeadline.getTime() + 14 * DAY);

        expect((await getApplication(appForfeit.id)).status).toBe("FORFEITED");
        expect((await historyOf(appForfeit.id)).some((h) => h.toStatus === "FORFEITED")).toBe(true);
        expect((await notificationsOf(svShort2.id)).length).toBeGreaterThanOrEqual(1);
        expect((await getApplication(appSub.id)).status).toBe("SUBMITTED");

        // Idempotent: chạy lần 2 cùng mốc giờ không đổi thêm gì
        const auditsBefore = (await auditOf(chToGrade.id)).length;
        const histBefore = (await historyOf(appForfeit.id)).length;
        const res2 = await runScheduledTransitions({ now: new Date(BASE) });
        expect(res2).toEqual({ opened: 0, screening: 0, started: 0, grading: 0, forfeited: 0 });
        expect((await auditOf(chToGrade.id)).length).toBe(auditsBefore);
        expect((await historyOf(appForfeit.id)).length).toBe(histBefore);
    });

    it("tính resultsDueAt theo cài đặt results.deadlineDays trong system_settings", async () => {
        const company = await makeCompany({ verified: true });
        const school = await makeSchoolStaff();
        await setSetting(db, "results.deadlineDays", 7, school.id);

        const submitDeadline = new Date(BASE - 10 * 60_000);
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
            opensAt: new Date(BASE - 15 * DAY),
            applyDeadline: new Date(BASE - 12 * DAY),
            workStartsAt: new Date(BASE - 10 * DAY),
            submitDeadline,
        });

        const res = await runScheduledTransitions({ now: new Date(BASE) });
        expect(res.grading).toBe(1);
        expect((await getChallenge(challenge.id)).resultsDueAt?.getTime()).toBe(submitDeadline.getTime() + 7 * DAY);
    });

    it("property-based: gọi runScheduledTransitions hai lần liên tiếp ở mọi mốc thời gian luôn idempotent ở lần 2", async () => {
        const company = await makeCompany({ verified: true });
        await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "APPROVED",
            opensAt: new Date(BASE),
            applyDeadline: new Date(BASE + 2 * DAY),
            workStartsAt: new Date(BASE + 4 * DAY),
            submitDeadline: new Date(BASE + 8 * DAY),
        });

        await fc.assert(
            fc.asyncProperty(fc.integer({ min: -2, max: 12 }), async (offsetDays) => {
                const clock = { now: new Date(BASE + offsetDays * DAY) };
                await runScheduledTransitions(clock);
                const second = await runScheduledTransitions(clock);
                expect(second).toEqual({ opened: 0, screening: 0, started: 0, grading: 0, forfeited: 0 });
            }),
            { numRuns: 10 },
        );
    });
});

describe("Concurrency (Promise.all và khóa FOR UPDATE / lạc quan)", () => {
    it("hai cán bộ SCHOOL gọi decideReview đồng thời trên cùng một bài -> đúng 1 thành công, 1 lỗi INVALID_TRANSITION", async () => {
        const company = await makeCompany({ verified: true });
        const school1 = await makeSchoolStaff();
        const school2 = await makeSchoolStaff();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "PENDING_REVIEW" });

        const results = await Promise.allSettled([
            decideReview(school1, challenge.id, { decision: "APPROVE", reason: "Đạt yêu cầu", checklist: {}, sectionComments: {} }),
            decideReview(school2, challenge.id, { decision: "REJECT", reason: "Không đạt", checklist: {}, sectionComments: {} }),
        ]);

        const ok = results.filter((r) => r.status === "fulfilled");
        const fail = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");

        expect(ok).toHaveLength(1);
        expect(fail).toHaveLength(1);
        expect(fail[0]!.reason).toBeInstanceOf(AppError);
        expect((fail[0]!.reason as AppError).code).toBe("INVALID_TRANSITION");

        const reviews = await reviewsOf(challenge.id);
        expect(reviews).toHaveLength(1);
        const finalStatus = (await getChallenge(challenge.id)).status;
        expect(finalStatus).toBe(reviews[0]!.decision === "APPROVE" ? "APPROVED" : "REJECTED");
    });

    it("hai thành viên công ty gọi advanceChallenge đồng thời trên cùng bài -> đúng 1 thành công, 1 lỗi INVALID_TRANSITION", async () => {
        const company = await makeCompany({ verified: true });
        const sv = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "IN_PROGRESS" });
        const app = await makeApplication(challenge.id, sv, "SHORTLISTED");

        const results = await Promise.allSettled([
            advanceChallenge(company.owner, challenge.id, "GRADING", { now: new Date(BASE) }),
            advanceChallenge(company.recruiter, challenge.id, "GRADING", { now: new Date(BASE) }),
        ]);

        const ok = results.filter((r) => r.status === "fulfilled");
        const fail = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");

        expect(ok).toHaveLength(1);
        expect(fail).toHaveLength(1);
        expect(fail[0]!.reason).toBeInstanceOf(AppError);
        expect((fail[0]!.reason as AppError).code).toBe("INVALID_TRANSITION");

        expect((await getChallenge(challenge.id)).status).toBe("GRADING");
        expect((await getApplication(app.id)).status).toBe("FORFEITED");
        const forfeitHistory = (await historyOf(app.id)).filter((h) => h.toStatus === "FORFEITED");
        expect(forfeitHistory).toHaveLength(1);
    });

    it("hai updateChallenge đồng thời với cùng expectedVersion -> đúng 1 thành công, 1 lỗi CONFLICT", async () => {
        const company = await makeCompany({ verified: true });
        const { id } = await createChallenge(company.owner, { title: "Bài toán ban đầu" });

        const results = await Promise.allSettled([
            updateChallenge(company.owner, id, { title: "Cập nhật từ OWNER" }, 1),
            updateChallenge(company.recruiter, id, { title: "Cập nhật từ RECRUITER" }, 1),
        ]);

        const ok = results.filter((r) => r.status === "fulfilled");
        const fail = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");

        expect(ok).toHaveLength(1);
        expect(fail).toHaveLength(1);
        expect(fail[0]!.reason).toBeInstanceOf(AppError);
        expect((fail[0]!.reason as AppError).code).toBe("CONFLICT");
        expect((await getChallenge(id)).version).toBe(2);
    });

    it("cancelChallenge và decideReview (REJECT) chạy đồng thời trên cùng bài PENDING_REVIEW -> đúng 1 thắng, trạng thái nhất quán", async () => {
        const company = await makeCompany({ verified: true });
        const school = await makeSchoolStaff();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "PENDING_REVIEW" });
        const auditBefore = (await auditOf(challenge.id)).length;

        const results = await Promise.allSettled([
            cancelChallenge(company.owner, challenge.id, "Hủy gấp"),
            decideReview(school, challenge.id, { decision: "REJECT", reason: "Không đạt", checklist: {}, sectionComments: {} }),
        ]);

        const ok = results.filter((r) => r.status === "fulfilled");
        const fail = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");

        expect(ok).toHaveLength(1);
        expect(fail).toHaveLength(1);
        expect(fail[0]!.reason).toBeInstanceOf(AppError);
        expect((fail[0]!.reason as AppError).code).toBe("INVALID_TRANSITION");

        const final = await getChallenge(challenge.id);
        expect(["CANCELLED", "REJECTED"]).toContain(final.status);
        expect((await auditOf(challenge.id)).length - auditBefore).toBe(1);
    });

    it("cancelChallenge và decideReview (APPROVE) chạy đồng thời trên cùng bài PENDING_REVIEW -> trạng thái cuối nhất quán, audit_logs khớp số lần thành công", async () => {
        const company = await makeCompany({ verified: true });
        const school = await makeSchoolStaff();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "PENDING_REVIEW" });
        const auditBefore = (await auditOf(challenge.id)).length;

        const results = await Promise.allSettled([
            cancelChallenge(company.owner, challenge.id, "Hủy gấp"),
            decideReview(school, challenge.id, { decision: "APPROVE", reason: "Duyệt", checklist: {}, sectionComments: {} }),
        ]);

        const ok = results.filter((r) => r.status === "fulfilled");
        const fail = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");

        expect(ok.length).toBeGreaterThanOrEqual(1);
        const final = await getChallenge(challenge.id);

        if (ok.length === 2) {
            expect(final.status).toBe("CANCELLED");
            expect(await reviewsOf(challenge.id)).toHaveLength(1);
        } else {
            expect(fail).toHaveLength(1);
            expect(fail[0]!.reason).toBeInstanceOf(AppError);
            expect((fail[0]!.reason as AppError).code).toBe("INVALID_TRANSITION");
            expect(final.status).toBe("CANCELLED");
            expect(await reviewsOf(challenge.id)).toHaveLength(0);
        }

        expect((await auditOf(challenge.id)).length - auditBefore).toBe(ok.length);
    });

    it("hai runScheduledTransitions chạy song song cùng mốc giờ -> tổng số chuyển đúng bằng số bài, không đếm đúp", async () => {
        const company = await makeCompany({ verified: true });
        await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "APPROVED",
            opensAt: new Date(BASE - HOUR),
            applyDeadline: new Date(BASE + 2 * DAY),
            workStartsAt: new Date(BASE + 3 * DAY),
            submitDeadline: new Date(BASE + 10 * DAY),
        });

        const [r1, r2] = await Promise.all([
            runScheduledTransitions({ now: new Date(BASE) }),
            runScheduledTransitions({ now: new Date(BASE) }),
        ]);

        expect(r1.opened + r2.opened).toBe(1);
    });
});
