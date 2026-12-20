import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, pool, schema } from "@/lib/db";
import { newId } from "@/lib/ids";
import {
    answerQuestion,
    askQuestion,
    cancelChallenge,
    cloneChallenge,
    createChallenge,
    decideReview,
    getChallengeDetail,
    listPublicChallenges,
    submitForReview,
    toggleBookmark,
    updateChallenge,
} from "@/modules/challenge/service";
import type { ChallengeStatus } from "@/modules/common/enums";
import { setSetting } from "@/modules/common/settings";
import { makeApplication, makeChallenge, makeCompany, makeSchoolStaff, makeSkills, makeStudent } from "./factories";
import {
    auditOf,
    bookmarkRows,
    criteriaOf,
    DAY,
    expectCode,
    fullDraft,
    getApplication,
    getChallenge,
    historyOf,
    HOUR,
    installNotificationFailure,
    makeUnassignedCompanyUser,
    notificationsOf,
    questionsOf,
    reviewsOf,
    skillsOf,
    snapshotsOf,
} from "./factories-challenge";

const BASE_NOW = new Date("2030-05-01T00:00:00.000Z").getTime();

async function expectTransactionFailure(promise: Promise<unknown>): Promise<void> {
    await expect(promise).rejects.toSatisfy((e: unknown) => {
        const err = e as { message?: unknown; cause?: { message?: unknown } } | null | undefined;
        return String(err?.cause?.message ?? err?.message ?? "").includes("test: ép lỗi giữa transaction");
    });
}

describe("createChallenge và updateChallenge", () => {
    it("OWNER và RECRUITER công ty VERIFIED tạo bản nháp tối thiểu và đầy đủ, có ghi audit_logs", async () => {
        const company = await makeCompany({ verified: true });
        const skills = await makeSkills();

        const minimal = await createChallenge(company.owner, { title: "Bản nháp tối thiểu 01" });
        const rowMin = await getChallenge(minimal.id);
        expect(rowMin.status).toBe("DRAFT");
        expect(rowMin.version).toBe(1);
        expect(rowMin.companyId).toBe(company.companyId);
        expect(rowMin.createdBy).toBe(company.owner.id);
        expect((await auditOf(minimal.id)).length).toBeGreaterThanOrEqual(1);

        const full = await createChallenge(company.recruiter, fullDraft(skills.map((s) => s.id), {}, BASE_NOW));
        const rowFull = await getChallenge(full.id);
        expect(rowFull.status).toBe("DRAFT");
        expect(rowFull.createdBy).toBe(company.recruiter.id);
        expect((await skillsOf(full.id)).length).toBe(2);
        expect((await criteriaOf(full.id)).length).toBe(4);
    });

    it("chặn REVIEWER, STUDENT, SCHOOL và tài khoản COMPANY chưa thuộc công ty nào khi tạo bài toán", async () => {
        const company = await makeCompany({ verified: true });
        const student = await makeStudent();
        const school = await makeSchoolStaff();
        const orphan = await makeUnassignedCompanyUser();

        await expectCode(createChallenge(company.reviewer, { title: "Bài toán của reviewer" }), "FORBIDDEN");
        await expectCode(createChallenge(student, { title: "Bài toán của sinh viên" }), "FORBIDDEN");
        await expectCode(createChallenge(school, { title: "Bài toán của nhà trường" }), "FORBIDDEN");
        await expectCode(createChallenge(orphan, { title: "Bài toán không công ty" }), "FORBIDDEN");
    });

    it("chặn công ty chưa được xác minh (PENDING, REJECTED, SUSPENDED) tạo bài toán", async () => {
        const pendingCo = await makeCompany({ verified: false });
        const err = await expectCode(createChallenge(pendingCo.owner, { title: "Bài toán chưa xác minh" }), "FORBIDDEN");
        expect(err.message.toLowerCase()).toContain("xác minh");

        for (const status of ["REJECTED", "SUSPENDED"] as const) {
            await db.update(schema.companies).set({ status }).where(eq(schema.companies.id, pendingCo.companyId));
            await expectCode(createChallenge(pendingCo.owner, { title: `Bài toán ${status}` }), "FORBIDDEN");
        }
    });

    it("chặn công ty có bài toán GRADING quá resultsDueAt chưa công bố tạo bài mới; đã công bố hoặc chưa quá hạn thì cho phép", async () => {
        const company = await makeCompany({ verified: true });
        const pastDue = new Date(Date.now() - 2 * HOUR);
        const { challenge: overdue } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
            resultsDueAt: pastDue,
        });

        const err = await expectCode(createChallenge(company.owner, { title: "Bài mới khi trễ kết quả" }), "FORBIDDEN");
        expect(err.message.toLowerCase()).toMatch(/trễ|quá hạn|kết quả/);

        // Sau khi công bố kết quả thì tạo lại bình thường
        await db.update(schema.challenges).set({ resultsPublishedAt: new Date() }).where(eq(schema.challenges.id, overdue.id));
        const created = await createChallenge(company.owner, { title: "Bài mới sau khi công bố" });
        expect(created.id).toBeTruthy();
    });

    it("updateChallenge sửa được khi DRAFT và CHANGES_REQUESTED, thay skills/criteria khi có và tăng version", async () => {
        const company = await makeCompany({ verified: true });
        const skills = await makeSkills(["React", "Go", "Rust"]);
        const { id } = await createChallenge(company.owner, fullDraft([skills[0]!.id, skills[1]!.id], {}, BASE_NOW));

        // Cập nhật không truyền skills/criteria -> giữ nguyên cũ, tăng version
        const res1 = await updateChallenge(company.recruiter, id, { title: "Tiêu đề đã cập nhật lần 1" }, 1);
        expect(res1.version).toBe(2);
        expect((await getChallenge(id)).title).toBe("Tiêu đề đã cập nhật lần 1");
        expect((await skillsOf(id)).length).toBe(2);
        expect((await criteriaOf(id)).length).toBe(4);

        // Chuyển sang CHANGES_REQUESTED rồi cập nhật thay toàn bộ skills & criteria
        await db.update(schema.challenges).set({ status: "CHANGES_REQUESTED" }).where(eq(schema.challenges.id, id));
        const res2 = await updateChallenge(
            company.owner,
            id,
            {
                skills: [{ skillId: skills[2]!.id, kind: "REQUIRED", level: 4 }],
                criteria: [
                    { name: "Tiêu chí A", description: "", category: "Kỹ thuật", weight: 50 },
                    { name: "Tiêu chí B", description: "", category: "Kỹ thuật", weight: 30 },
                    { name: "Tiêu chí C", description: "", category: "Báo cáo", weight: 20 },
                ],
            },
            2,
        );
        expect(res2.version).toBe(3);
        const newSkills = await skillsOf(id);
        expect(newSkills.map((s) => s.skillId)).toEqual([skills[2]!.id]);
        const newCriteria = await criteriaOf(id);
        expect(newCriteria.map((c) => c.weight)).toEqual([50, 30, 20]);
        expect((await auditOf(id)).length).toBeGreaterThanOrEqual(3);
    });

    it("khóa lạc quan expectedVersion lệch trả CONFLICT và không thay đổi DB", async () => {
        const company = await makeCompany({ verified: true });
        const { id } = await createChallenge(company.owner, { title: "Bài toán khóa lạc quan" });

        await expectCode(updateChallenge(company.owner, id, { title: "Ghi đè sai version" }, 99), "CONFLICT");
        await expectCode(updateChallenge(company.owner, id, { title: "Ghi đè version 0" }, 0), "CONFLICT");

        const row = await getChallenge(id);
        expect(row.title).toBe("Bài toán khóa lạc quan");
        expect(row.version).toBe(1);
    });

    it("chặn updateChallenge khi bài toán không ở DRAFT hoặc CHANGES_REQUESTED", async () => {
        const company = await makeCompany({ verified: true });
        const blocked: ChallengeStatus[] = ["PENDING_REVIEW", "APPROVED", "OPEN", "SCREENING", "IN_PROGRESS", "GRADING", "CLOSED", "REJECTED", "CANCELLED"];

        for (const status of blocked) {
            const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status });
            if (status === "CANCELLED") {
                await db.update(schema.challenges).set({ cancelReason: "Lý do" }).where(eq(schema.challenges.id, challenge.id));
            }
            await expectCode(updateChallenge(company.owner, challenge.id, { title: "Cố sửa trái phép" }), "INVALID_TRANSITION");
        }
    });

    it("phân quyền và IDOR khi updateChallenge: công ty khác -> NOT_FOUND, REVIEWER/STUDENT/SCHOOL -> FORBIDDEN", async () => {
        const coA = await makeCompany({ verified: true });
        const coB = await makeCompany({ verified: true });
        const student = await makeStudent();
        const school = await makeSchoolStaff();
        const { id } = await createChallenge(coA.owner, { title: "Bài toán công ty A" });

        await expectCode(updateChallenge(coB.owner, id, { title: "Công ty B sửa lén" }), "NOT_FOUND");
        await expectCode(updateChallenge(coB.recruiter, id, { title: "Recruiter B sửa lén" }), "NOT_FOUND");
        await expectCode(updateChallenge(coA.reviewer, id, { title: "Reviewer sửa lén" }), "FORBIDDEN");
        await expectCode(updateChallenge(student, id, { title: "Sinh viên sửa lén" }), "FORBIDDEN");
        await expectCode(updateChallenge(school, id, { title: "Trường sửa lén" }), "FORBIDDEN");
        await expectCode(updateChallenge(coA.owner, newId(), { title: "Không tồn tại" }), "NOT_FOUND");
    });
});

describe("submitForReview", () => {
    it("gửi duyệt hợp lệ chuyển sang PENDING_REVIEW, lưu challenge_snapshots, ghi audit_logs và thông báo mọi SCHOOL", async () => {
        const company = await makeCompany({ verified: true });
        const school1 = await makeSchoolStaff();
        const school2 = await makeSchoolStaff();
        const skills = await makeSkills();

        const { id } = await createChallenge(company.owner, fullDraft(skills.map((s) => s.id), {}, BASE_NOW));
        await submitForReview(company.owner, id, { now: new Date(BASE_NOW) });

        const row = await getChallenge(id);
        expect(row.status).toBe("PENDING_REVIEW");

        const snaps = await snapshotsOf(id);
        expect(snaps.length).toBe(1);
        expect(snaps[0]!.version).toBe(row.version);

        expect((await auditOf(id)).length).toBeGreaterThanOrEqual(2);
        expect((await notificationsOf(school1.id)).length).toBeGreaterThanOrEqual(1);
        expect((await notificationsOf(school2.id)).length).toBeGreaterThanOrEqual(1);
    });

    it("bản nháp không đủ điều kiện ném VALIDATION kèm fields đầy đủ", async () => {
        const company = await makeCompany({ verified: true });
        const { id } = await createChallenge(company.owner, {
            title: "Bài toán thiếu nhiều trường",
            problem: "",
            deliverables: "",
            estimatedHours: 50,
            criteria: [
                { name: "Tiêu chí 1", description: "", category: "Chung", weight: 50 },
                { name: "Tiêu chí 2", description: "", category: "Chung", weight: 40 },
            ],
        });

        const err = await expectCode(submitForReview(company.owner, id, { now: new Date(BASE_NOW) }), "VALIDATION");
        expect(err.fields).toBeDefined();
        expect(err.fields).toHaveProperty("problem");
        expect(err.fields).toHaveProperty("deliverables");
        expect(err.fields).toHaveProperty("criteria");
        expect(err.fields).toHaveProperty("skills");
        expect(err.fields).toHaveProperty("estimatedHours");
        expect((await getChallenge(id)).status).toBe("DRAFT");
    });

    it("đọc giới hạn giờ từ system_settings (challenge.maxEstimatedHours) qua setSetting", async () => {
        const company = await makeCompany({ verified: true });
        const school = await makeSchoolStaff();
        const skills = await makeSkills();

        await setSetting(db, "challenge.maxEstimatedHours", 20, school.id);
        const { id } = await createChallenge(company.owner, fullDraft(skills.map((s) => s.id), { estimatedHours: 25 }, BASE_NOW));

        const err = await expectCode(submitForReview(company.owner, id, { now: new Date(BASE_NOW) }), "VALIDATION");
        expect(err.fields).toHaveProperty("estimatedHours");

        await setSetting(db, "challenge.maxEstimatedHours", 60, school.id);
        await submitForReview(company.owner, id, { now: new Date(BASE_NOW) });
        expect((await getChallenge(id)).status).toBe("PENDING_REVIEW");
    });

    it("chặn gửi duyệt khi công ty chưa xác minh, công ty trễ kết quả, sai quyền hoặc sai trạng thái", async () => {
        const coVerified = await makeCompany({ verified: true });
        const coOther = await makeCompany({ verified: true });
        const skills = await makeSkills();
        const { id } = await createChallenge(coVerified.owner, fullDraft(skills.map((s) => s.id), {}, BASE_NOW));

        await expectCode(submitForReview(coVerified.reviewer, id), "FORBIDDEN");
        await expectCode(submitForReview(coOther.owner, id), "NOT_FOUND");

        // Công ty bị chuyển về SUSPENDED trước khi gửi
        await db.update(schema.companies).set({ status: "SUSPENDED" }).where(eq(schema.companies.id, coVerified.companyId));
        await expectCode(submitForReview(coVerified.owner, id), "FORBIDDEN");
        await db.update(schema.companies).set({ status: "VERIFIED" }).where(eq(schema.companies.id, coVerified.companyId));

        // Công ty có bài GRADING quá hạn
        const { challenge: overdue } = await makeChallenge({
            companyId: coVerified.companyId,
            createdBy: coVerified.owner.id,
            status: "GRADING",
            resultsDueAt: new Date(BASE_NOW - HOUR),
        });
        await expectCode(submitForReview(coVerified.owner, id, { now: new Date(BASE_NOW) }), "FORBIDDEN");
        await db.update(schema.challenges).set({ resultsPublishedAt: new Date(BASE_NOW) }).where(eq(schema.challenges.id, overdue.id));

        // Gửi duyệt thành công rồi gửi lại lần 2 -> INVALID_TRANSITION
        await submitForReview(coVerified.owner, id, { now: new Date(BASE_NOW) });
        await expectCode(submitForReview(coVerified.owner, id, { now: new Date(BASE_NOW) }), "INVALID_TRANSITION");
    });

    it("rollback toàn bộ transaction khi tạo thông báo bị lỗi giữa chừng", async () => {
        const company = await makeCompany({ verified: true });
        await makeSchoolStaff();
        const skills = await makeSkills();
        const { id } = await createChallenge(company.owner, fullDraft(skills.map((s) => s.id), {}, BASE_NOW));

        const removeTrigger = await installNotificationFailure();
        try {
            await expectTransactionFailure(submitForReview(company.owner, id, { now: new Date(BASE_NOW) }));
        } finally {
            await removeTrigger();
        }

        expect((await getChallenge(id)).status).toBe("DRAFT");
        expect(await snapshotsOf(id)).toHaveLength(0);
    });
});

describe("decideReview và DB trigger khóa tiêu chí", () => {
    it("chỉ SCHOOL được duyệt; bắt buộc reason không rỗng", async () => {
        const company = await makeCompany({ verified: true });
        const school = await makeSchoolStaff();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "PENDING_REVIEW" });

        await expectCode(decideReview(company.owner, challenge.id, { decision: "APPROVE", reason: "Tự duyệt", checklist: {}, sectionComments: {} }), "FORBIDDEN");
        await expectCode(decideReview(student, challenge.id, { decision: "APPROVE", reason: "SV duyệt", checklist: {}, sectionComments: {} }), "FORBIDDEN");
        await expectCode(decideReview(school, challenge.id, { decision: "APPROVE", reason: "   ", checklist: {}, sectionComments: {} }), "VALIDATION");
    });

    it("APPROVE đặt criteriaLockedAt, ghi challenge_reviews/audit/notification, và DB trigger chặn sửa/xóa/thêm tiêu chí", async () => {
        const company = await makeCompany({ verified: true });
        const school = await makeSchoolStaff();
        const { challenge, criteria } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "PENDING_REVIEW",
        });

        await decideReview(school, challenge.id, {
            decision: "APPROVE",
            reason: "Đề bài rõ ràng, tiêu chí đo lường được",
            checklist: { clearProblem: true, measurableCriteria: true },
            sectionComments: {},
        });

        const updated = await getChallenge(challenge.id);
        expect(updated.status).toBe("APPROVED");
        expect(updated.criteriaLockedAt).not.toBeNull();

        const reviews = await reviewsOf(challenge.id);
        expect(reviews).toHaveLength(1);
        expect(reviews[0]!.decision).toBe("APPROVE");
        expect(reviews[0]!.reviewerId).toBe(school.id);
        expect((await auditOf(challenge.id)).length).toBeGreaterThanOrEqual(1);
        expect((await notificationsOf(company.owner.id)).length).toBeGreaterThanOrEqual(1);

        // Không thể duyệt lại lần 2
        await expectCode(
            decideReview(school, challenge.id, { decision: "REJECT", reason: "Đổi ý", checklist: {}, sectionComments: {} }),
            "INVALID_TRANSITION",
        );

        // Kiểm tra trực tiếp DB trigger challenge_criteria_lock_guard_trg bằng SQL
        const firstId = criteria[0]!.id;
        await expect(pool.query("UPDATE challenge_criteria SET weight = 10 WHERE id = $1", [firstId])).rejects.toMatchObject({ code: "23001" });
        await expect(pool.query("DELETE FROM challenge_criteria WHERE id = $1", [firstId])).rejects.toMatchObject({ code: "23001" });
        await expect(
            pool.query(
                "INSERT INTO challenge_criteria (challenge_id, position, name, weight) VALUES ($1, 9, 'Tiêu chí lén', 1)",
                [challenge.id],
            ),
        ).rejects.toMatchObject({ code: "23001" });
    });

    it("REQUEST_CHANGES và REJECT chuyển đúng trạng thái, giữ criteriaLockedAt=null, lưu review và thông báo người tạo", async () => {
        const company = await makeCompany({ verified: true });
        const school = await makeSchoolStaff();
        const { challenge: ch1 } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "PENDING_REVIEW" });
        const { challenge: ch2 } = await makeChallenge({ companyId: company.companyId, createdBy: company.recruiter.id, status: "PENDING_REVIEW" });

        await decideReview(school, ch1.id, {
            decision: "REQUEST_CHANGES",
            reason: "Cần làm rõ dữ liệu đầu vào",
            checklist: { clearProblem: false },
            sectionComments: { problem: "Thiếu kích thước tập dữ liệu" },
        });
        const r1 = await getChallenge(ch1.id);
        expect(r1.status).toBe("CHANGES_REQUESTED");
        expect(r1.criteriaLockedAt).toBeNull();
        expect((await reviewsOf(ch1.id))[0]!.sectionComments).toEqual({ problem: "Thiếu kích thước tập dữ liệu" });
        expect((await notificationsOf(company.owner.id)).length).toBeGreaterThanOrEqual(1);

        await decideReview(school, ch2.id, {
            decision: "REJECT",
            reason: "Không phù hợp quy định nhà trường",
            checklist: {},
            sectionComments: {},
        });
        const r2 = await getChallenge(ch2.id);
        expect(r2.status).toBe("REJECTED");
        expect(r2.criteriaLockedAt).toBeNull();
        expect((await notificationsOf(company.recruiter.id)).length).toBeGreaterThanOrEqual(1);
    });

    it("rollback khi lỗi xảy ra giữa transaction trong decideReview", async () => {
        const company = await makeCompany({ verified: true });
        const school = await makeSchoolStaff();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "PENDING_REVIEW" });

        const removeTrigger = await installNotificationFailure();
        try {
            await expectTransactionFailure(
                decideReview(school, challenge.id, { decision: "APPROVE", reason: "Đạt", checklist: {}, sectionComments: {} }),
            );
        } finally {
            await removeTrigger();
        }

        const after = await getChallenge(challenge.id);
        expect(after.status).toBe("PENDING_REVIEW");
        expect(after.criteriaLockedAt).toBeNull();
        expect(await reviewsOf(challenge.id)).toHaveLength(0);
    });
});

describe("cancelChallenge", () => {
    it("hủy bài toán từ IN_PROGRESS chuyển đơn APPLIED và SHORTLISTED sang REJECTED kèm lý do, lịch sử và thông báo", async () => {
        const company = await makeCompany({ verified: true });
        const svApplied = await makeStudent();
        const svShortlisted = await makeStudent();
        const svWithdrawn = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "IN_PROGRESS" });

        const appApplied = await makeApplication(challenge.id, svApplied, "APPLIED");
        const appShortlisted = await makeApplication(challenge.id, svShortlisted, "SHORTLISTED");
        const appWithdrawn = await makeApplication(challenge.id, svWithdrawn, "WITHDRAWN");

        await cancelChallenge(company.owner, challenge.id, "Thay đổi kế hoạch tuyển dụng");

        const chAfter = await getChallenge(challenge.id);
        expect(chAfter.status).toBe("CANCELLED");
        expect(chAfter.cancelReason).toBe("Thay đổi kế hoạch tuyển dụng");
        expect((await auditOf(challenge.id)).length).toBeGreaterThanOrEqual(1);

        for (const [app, sv] of [[appApplied, svApplied], [appShortlisted, svShortlisted]] as const) {
            const row = await getApplication(app.id);
            expect(row.status).toBe("REJECTED");
            expect(row.statusReason).toContain("Bài toán đã bị hủy");
            const hist = await historyOf(app.id);
            expect(hist.some((h) => h.toStatus === "REJECTED")).toBe(true);
            expect((await notificationsOf(sv.id)).length).toBeGreaterThanOrEqual(1);
        }

        // Đơn đã rút trước đó giữ nguyên trạng thái WITHDRAWN
        expect((await getApplication(appWithdrawn.id)).status).toBe("WITHDRAWN");
    });

    it("bắt buộc reason không rỗng; chặn hủy từ GRADING, CLOSED, REJECTED và chặn sai quyền", async () => {
        const company = await makeCompany({ verified: true });
        const otherCo = await makeCompany({ verified: true });
        const { challenge: chOpen } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "OPEN" });

        await expectCode(cancelChallenge(company.owner, chOpen.id, "   "), "VALIDATION", "INVALID_TRANSITION");
        await expectCode(cancelChallenge(company.reviewer, chOpen.id, "Lý do hợp lệ"), "FORBIDDEN");
        await expectCode(cancelChallenge(otherCo.owner, chOpen.id, "Lý do hợp lệ"), "NOT_FOUND");

        for (const status of ["GRADING", "CLOSED", "REJECTED"] as const) {
            const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status });
            await expectCode(cancelChallenge(company.owner, challenge.id, "Muốn hủy muộn"), "INVALID_TRANSITION");
        }
    });
});

describe("cloneChallenge", () => {
    it("nhân bản thành DRAFT mới, nối hậu tố ' (bản sao)', giữ skills và criteria, bỏ 4 mốc thời gian", async () => {
        const company = await makeCompany({ verified: true });
        const skills = await makeSkills(["TypeScript", "PostgreSQL"]);
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "CLOSED",
            locked: true,
            skillIds: skills.map((s) => s.id),
        });

        const cloned = await cloneChallenge(company.recruiter, challenge.id);
        expect(cloned.id).not.toBe(challenge.id);

        const row = await getChallenge(cloned.id);
        expect(row.status).toBe("DRAFT");
        expect(row.title).toBe(`${challenge.title} (bản sao)`);
        expect(row.opensAt).toBeNull();
        expect(row.applyDeadline).toBeNull();
        expect(row.workStartsAt).toBeNull();
        expect(row.submitDeadline).toBeNull();
        expect(row.criteriaLockedAt).toBeNull();
        expect(row.version).toBe(1);

        const clonedSkills = await skillsOf(cloned.id);
        expect(clonedSkills.map((s) => s.skillId).sort()).toEqual(skills.map((s) => s.id).sort());
        const clonedCriteria = await criteriaOf(cloned.id);
        expect(clonedCriteria.map((c) => c.weight)).toEqual([40, 30, 20, 10]);
        expect((await auditOf(cloned.id)).length).toBeGreaterThanOrEqual(1);
    });

    it("chặn REVIEWER và người công ty khác nhân bản", async () => {
        const coA = await makeCompany({ verified: true });
        const coB = await makeCompany({ verified: true });
        const { challenge } = await makeChallenge({ companyId: coA.companyId, createdBy: coA.owner.id, status: "OPEN" });

        await expectCode(cloneChallenge(coA.reviewer, challenge.id), "FORBIDDEN");
        await expectCode(cloneChallenge(coB.owner, challenge.id), "NOT_FOUND");
    });
});

describe("listPublicChallenges", () => {
    it("mặc định chỉ trả bài OPEN, không lộ bài DRAFT/PENDING_REVIEW/APPROVED/REJECTED/CANCELLED", async () => {
        const company = await makeCompany({ verified: true });
        const { challenge: openCh } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "OPEN" });
        for (const status of ["DRAFT", "PENDING_REVIEW", "CHANGES_REQUESTED", "APPROVED", "REJECTED"] as const) {
            await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status });
        }

        const page = await listPublicChallenges({ sort: "newest", limit: 20 }, null);
        expect(page.items.map((x) => x.id)).toEqual([openCh.id]);
    });

    it("tìm kiếm tiếng Việt có dấu và không dấu (f_unaccent + trigram), an toàn trước SQL injection", async () => {
        const company = await makeCompany({ verified: true });
        const { challenge: aiCh } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "OPEN" });
        const { challenge: daklakCh } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "OPEN" });
        await db.update(schema.challenges).set({ title: "Trí tuệ nhân tạo cho hệ thống giao thông" }).where(eq(schema.challenges.id, aiCh.id));
        await db.update(schema.challenges).set({ title: "Ứng dụng du lịch Đắk Lắk" }).where(eq(schema.challenges.id, daklakCh.id));

        const resNoAccent = await listPublicChallenges({ q: "tri tue nhan tao", sort: "newest", limit: 12 }, null);
        expect(resNoAccent.items.map((x) => x.id)).toContain(aiCh.id);
        expect(resNoAccent.items.map((x) => x.id)).not.toContain(daklakCh.id);

        const resAccent = await listPublicChallenges({ q: "Trí tuệ", sort: "newest", limit: 12 }, null);
        expect(resAccent.items.map((x) => x.id)).toContain(aiCh.id);

        const resD = await listPublicChallenges({ q: "dak lak", sort: "newest", limit: 12 }, null);
        expect(resD.items.map((x) => x.id)).toContain(daklakCh.id);

        // SQL injection không làm hỏng truy vấn hay xóa bảng
        const sqli = await listPublicChallenges({ q: "' OR 1=1; DROP TABLE challenges; --", sort: "newest", limit: 12 }, null);
        expect(sqli.items).toEqual([]);
        expect(await getChallenge(aiCh.id)).toBeDefined();
    });

    it("lọc theo kỹ năng, lĩnh vực, hình thức làm việc, phúc lợi, số giờ và sắp xếp đúng", async () => {
        const company = await makeCompany({ verified: true });
        const skills = await makeSkills(["Python", "Kubernetes"]);
        const { challenge: ch1 } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            skillIds: [skills[0]!.id],
            applyDeadline: new Date(BASE_NOW + 2 * DAY),
            estimatedHours: 12,
        });
        const { challenge: ch2 } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            skillIds: [skills[1]!.id],
            applyDeadline: new Date(BASE_NOW + 5 * DAY),
            estimatedHours: 30,
        });

        await db.update(schema.challenges).set({ field: "AI & Dữ liệu", workMode: "REMOTE", benefitMin: 5_000_000, benefitMax: 8_000_000 }).where(eq(schema.challenges.id, ch1.id));
        await db.update(schema.challenges).set({ field: "Hạ tầng", workMode: "ONSITE", benefitMin: 2_000_000, benefitMax: 3_000_000 }).where(eq(schema.challenges.id, ch2.id));

        const bySkill = await listPublicChallenges({ skillIds: [skills[0]!.id], sort: "newest", limit: 12 }, null);
        expect(bySkill.items.map((x) => x.id)).toEqual([ch1.id]);

        const byField = await listPublicChallenges({ field: "Hạ tầng", sort: "newest", limit: 12 }, null);
        expect(byField.items.map((x) => x.id)).toEqual([ch2.id]);

        const byMode = await listPublicChallenges({ workMode: "REMOTE", sort: "newest", limit: 12 }, null);
        expect(byMode.items.map((x) => x.id)).toEqual([ch1.id]);

        const byHours = await listPublicChallenges({ maxHours: 15, sort: "newest", limit: 12 }, null);
        expect(byHours.items.map((x) => x.id)).toEqual([ch1.id]);

        const byDeadline = await listPublicChallenges({ sort: "deadline", limit: 12 }, null);
        expect(byDeadline.items.map((x) => x.id)).toEqual([ch1.id, ch2.id]);

        const byBenefit = await listPublicChallenges({ sort: "benefit", limit: 12 }, null);
        expect(byBenefit.items.map((x) => x.id)).toEqual([ch1.id, ch2.id]);
    });

    it("phân trang cursor qua nhiều hơn 2 trang không trùng, không sót bản ghi nào", async () => {
        const company = await makeCompany({ verified: true });
        const createdIds: string[] = [];
        for (let i = 0; i < 7; i++) {
            const { challenge } = await makeChallenge({
                companyId: company.companyId,
                createdBy: company.owner.id,
                status: "OPEN",
                applyDeadline: new Date(BASE_NOW + (i + 1) * DAY),
            });
            createdIds.push(challenge.id);
        }

        const seen: string[] = [];
        let cursor: string | undefined;
        let pages = 0;
        do {
            const page = await listPublicChallenges({ sort: "newest", limit: 3, cursor }, null);
            seen.push(...page.items.map((item) => String(item.id)));
            cursor = page.nextCursor ?? undefined;
            pages++;
            expect(pages).toBeLessThanOrEqual(5);
        } while (cursor);

        expect(pages).toBe(3);
        expect(new Set(seen).size).toBe(7);
        expect(seen.sort()).toEqual([...createdIds].sort());
    });
});

describe("getChallengeDetail", () => {
    it("bài DRAFT/PENDING_REVIEW chỉ thành viên công ty sở hữu và SCHOOL xem được; khách, SV và công ty khác nhận NOT_FOUND", async () => {
        const coA = await makeCompany({ verified: true });
        const coB = await makeCompany({ verified: true });
        const school = await makeSchoolStaff();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: coA.companyId, createdBy: coA.owner.id, status: "DRAFT" });

        expect((await getChallengeDetail(coA.owner, challenge.id)).id).toBe(challenge.id);
        expect((await getChallengeDetail(coA.reviewer, challenge.id)).id).toBe(challenge.id);
        expect((await getChallengeDetail(school, challenge.id)).id).toBe(challenge.id);

        await expectCode(getChallengeDetail(null, challenge.id), "NOT_FOUND");
        await expectCode(getChallengeDetail(student, challenge.id), "NOT_FOUND");
        await expectCode(getChallengeDetail(coB.owner, challenge.id), "NOT_FOUND");
        await expectCode(getChallengeDetail(school, newId()), "NOT_FOUND");
    });

    it("bài OPEN công khai cho cả khách chưa đăng nhập, kèm skills và criteria", async () => {
        const company = await makeCompany({ verified: true });
        const skills = await makeSkills(["React", "Node.js"]);
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            skillIds: skills.map((s) => s.id),
        });

        const detail = await getChallengeDetail(null, challenge.id);
        expect(detail.id).toBe(challenge.id);
        expect(Array.isArray(detail.skills)).toBe(true);
        expect((detail.skills as unknown[]).length).toBe(2);
        expect(Array.isArray(detail.criteria)).toBe(true);
        expect((detail.criteria as unknown[]).length).toBe(4);
    });
});

describe("askQuestion, answerQuestion và toggleBookmark", () => {
    it("sinh viên hỏi và chỉ thành viên công ty sở hữu được trả lời, có thông báo cho người hỏi", async () => {
        const coA = await makeCompany({ verified: true });
        const coB = await makeCompany({ verified: true });
        const student = await makeStudent();
        const school = await makeSchoolStaff();
        const { challenge } = await makeChallenge({ companyId: coA.companyId, createdBy: coA.owner.id, status: "OPEN" });

        await expectCode(askQuestion(student, challenge.id, "   "), "VALIDATION");
        const { id: qId } = await askQuestion(student, challenge.id, "Bài làm có được dùng thư viện ngoài không?");
        const rowsBefore = await questionsOf(challenge.id);
        expect(rowsBefore).toHaveLength(1);
        expect(rowsBefore[0]!.answer).toBeNull();

        // Không phải thành viên công ty sở hữu không được trả lời
        await expectCode(answerQuestion(student, qId, "Tự trả lời"), "FORBIDDEN", "NOT_FOUND");
        await expectCode(answerQuestion(school, qId, "Trường trả lời"), "FORBIDDEN", "NOT_FOUND");
        await expectCode(answerQuestion(coB.owner, qId, "Công ty khác trả lời"), "FORBIDDEN", "NOT_FOUND");
        await expectCode(answerQuestion(coA.owner, qId, "   "), "VALIDATION");

        await answerQuestion(coA.recruiter, qId, "Được phép dùng thư viện mã nguồn mở có giấy phép MIT.");
        const rowsAfter = await questionsOf(challenge.id);
        expect(rowsAfter[0]!.answer).toContain("MIT");
        expect(rowsAfter[0]!.answeredBy).toBe(coA.recruiter.id);
        expect(rowsAfter[0]!.answeredAt).not.toBeNull();
        expect((await notificationsOf(student.id)).length).toBeGreaterThanOrEqual(1);
    });

    it("toggleBookmark bật/tắt luân phiên và độc lập giữa các người dùng", async () => {
        const company = await makeCompany({ verified: true });
        const sv1 = await makeStudent();
        const sv2 = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "OPEN" });

        expect(await toggleBookmark(sv1, challenge.id)).toEqual({ bookmarked: true });
        expect(await bookmarkRows(sv1.id, challenge.id)).toHaveLength(1);

        expect(await toggleBookmark(sv2, challenge.id)).toEqual({ bookmarked: true });
        expect(await toggleBookmark(sv1, challenge.id)).toEqual({ bookmarked: false });
        expect(await bookmarkRows(sv1.id, challenge.id)).toHaveLength(0);
        expect(await bookmarkRows(sv2.id, challenge.id)).toHaveLength(1);

        expect(await toggleBookmark(sv1, challenge.id)).toEqual({ bookmarked: true });
        await expectCode(toggleBookmark(sv1, newId()), "NOT_FOUND");
    });
});
