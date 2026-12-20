import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/lib/db";
import {
    apply,
    getApplicationDetail,
    listApplicants,
    rejectApplications,
    shortlist,
    withdraw,
} from "@/modules/application/service";
import {
    advanceChallenge,
    answerQuestion,
    cancelChallenge,
    cloneChallenge,
    decideReview,
    getChallengeDetail,
    submitForReview,
    updateChallenge,
} from "@/modules/challenge/service";
import { AppError, type ErrorCode } from "@/modules/common/errors";
import {
    assignGraders,
    finishAssignment,
    getRanking,
    getStudentResult,
    publishResults,
    replyAppeal,
    resolveAppeal,
    saveScores,
    selectCandidates,
    submitAppeal,
} from "@/modules/grading/service";
import { listSubmissionVersions, submitWork } from "@/modules/submission/service";
import { makeApplication, makeChallenge, makeCompany, makeSchoolStaff, makeStudent, makeSubmission } from "./factories";

async function expectIdorBlocked(
    promise: Promise<unknown>,
    allowedCodes: readonly ErrorCode[] = ["NOT_FOUND", "FORBIDDEN"],
): Promise<AppError> {
    try {
        await promise;
        expect.fail(`Kỳ vọng chặn truy cập (${allowedCodes.join("|")}) nhưng lời gọi đã thành công`);
    } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect(allowedCodes).toContain((err as AppError).code);
        return err as AppError;
    }
}

describe("IDOR & phân quyền chéo — module challenge", () => {
    it("công ty khác, REVIEWER, STUDENT, SCHOOL không thể sửa/gửi duyệt/hủy/nhân bản/chuyển trạng thái/trả lời hỏi đáp bài toán của công ty A", async () => {
        const companyA = await makeCompany();
        const companyB = await makeCompany();
        const student = await makeStudent();
        const school = await makeSchoolStaff();

        const { challenge: draftA } = await makeChallenge({
            companyId: companyA.companyId,
            createdBy: companyA.owner.id,
            status: "DRAFT",
        });
        const { challenge: pendingA } = await makeChallenge({
            companyId: companyA.companyId,
            createdBy: companyA.owner.id,
            status: "PENDING_REVIEW",
        });
        const { challenge: openA } = await makeChallenge({
            companyId: companyA.companyId,
            createdBy: companyA.owner.id,
            status: "OPEN",
        });

        const [qA] = await db
            .insert(schema.challengeQuestions)
            .values({
                challengeId: openA.id,
                askerId: student.id,
                question: "Bài toán có hỗ trợ làm từ xa không?",
            })
            .returning();

        // getChallengeDetail trên bài DRAFT: người ngoài công ty và chưa đăng nhập → NOT_FOUND
        await expectIdorBlocked(getChallengeDetail(companyB.owner, draftA.id), ["NOT_FOUND"]);
        await expectIdorBlocked(getChallengeDetail(student, draftA.id), ["NOT_FOUND"]);
        await expectIdorBlocked(getChallengeDetail(null, draftA.id), ["NOT_FOUND"]);

        // updateChallenge
        await expectIdorBlocked(updateChallenge(companyB.owner, draftA.id, { title: "Tiêu đề bị sửa trái phép" }), ["NOT_FOUND"]);
        await expectIdorBlocked(updateChallenge(companyA.reviewer, draftA.id, { title: "Tiêu đề bị sửa trái phép" }), ["FORBIDDEN"]);
        await expectIdorBlocked(updateChallenge(student, draftA.id, { title: "Tiêu đề bị sửa trái phép" }), ["FORBIDDEN"]);
        await expectIdorBlocked(updateChallenge(school, draftA.id, { title: "Tiêu đề bị sửa trái phép" }), ["FORBIDDEN"]);

        // submitForReview
        await expectIdorBlocked(submitForReview(companyB.owner, draftA.id), ["NOT_FOUND"]);
        await expectIdorBlocked(submitForReview(companyA.reviewer, draftA.id), ["FORBIDDEN"]);
        await expectIdorBlocked(submitForReview(student, draftA.id), ["FORBIDDEN"]);

        // cancelChallenge
        await expectIdorBlocked(cancelChallenge(companyB.owner, draftA.id, "Hủy trái phép"), ["NOT_FOUND"]);
        await expectIdorBlocked(cancelChallenge(companyA.reviewer, draftA.id, "Hủy trái phép"), ["FORBIDDEN"]);
        await expectIdorBlocked(cancelChallenge(student, draftA.id, "Hủy trái phép"), ["FORBIDDEN"]);

        // cloneChallenge
        await expectIdorBlocked(cloneChallenge(companyB.owner, draftA.id), ["NOT_FOUND"]);
        await expectIdorBlocked(cloneChallenge(companyA.reviewer, draftA.id), ["FORBIDDEN"]);
        await expectIdorBlocked(cloneChallenge(student, draftA.id), ["FORBIDDEN"]);

        // decideReview (chỉ SCHOOL)
        const approveInput = { decision: "APPROVE" as const, reason: "Tự duyệt trái phép", checklist: {}, sectionComments: {} };
        await expectIdorBlocked(decideReview(companyA.owner, pendingA.id, approveInput), ["FORBIDDEN"]);
        await expectIdorBlocked(decideReview(companyB.owner, pendingA.id, approveInput), ["FORBIDDEN"]);
        await expectIdorBlocked(decideReview(student, pendingA.id, approveInput), ["FORBIDDEN"]);

        // advanceChallenge
        await expectIdorBlocked(advanceChallenge(companyB.owner, openA.id, "SCREENING"), ["NOT_FOUND"]);
        await expectIdorBlocked(advanceChallenge(companyA.reviewer, openA.id, "SCREENING"), ["FORBIDDEN"]);
        await expectIdorBlocked(advanceChallenge(student, openA.id, "SCREENING"), ["FORBIDDEN"]);

        // answerQuestion
        await expectIdorBlocked(answerQuestion(companyB.owner, qA!.id, "Trả lời giả mạo"), ["NOT_FOUND"]);
        await expectIdorBlocked(answerQuestion(student, qA!.id, "Sinh viên tự trả lời"), ["FORBIDDEN"]);

        // Kiểm tra DB không bị thay đổi sau toàn bộ các lời gọi trái phép
        const [draftAfter] = await db.select().from(schema.challenges).where(eq(schema.challenges.id, draftA.id));
        expect(draftAfter!.title).toBe(draftA.title);
        expect(draftAfter!.status).toBe("DRAFT");
        expect(draftAfter!.version).toBe(draftA.version);

        const [pendingAfter] = await db.select().from(schema.challenges).where(eq(schema.challenges.id, pendingA.id));
        expect(pendingAfter!.status).toBe("PENDING_REVIEW");

        const [openAfter] = await db.select().from(schema.challenges).where(eq(schema.challenges.id, openA.id));
        expect(openAfter!.status).toBe("OPEN");

        const [qAfter] = await db.select().from(schema.challengeQuestions).where(eq(schema.challengeQuestions.id, qA!.id));
        expect(qAfter!.answer).toBeNull();
    });
});

describe("IDOR & phân quyền chéo — module application", () => {
    it("công ty khác, sinh viên khác, vai trò sai không thể xem/rút/chọn/loại đơn của người khác và DB không đổi", async () => {
        const companyA = await makeCompany();
        const companyB = await makeCompany();
        const studentA = await makeStudent();
        const studentB = await makeStudent();
        const school = await makeSchoolStaff();

        const { challenge: chA } = await makeChallenge({
            companyId: companyA.companyId,
            createdBy: companyA.owner.id,
            status: "OPEN",
            slots: 5,
            positions: 2,
        });
        const appA = await makeApplication(chA.id, studentA, "APPLIED");

        const validApplyInput = {
            motivation: "Mong muốn tham gia",
            cvId: null,
            consents: { dataProcessing: true as const, ipTerms: true as const, retainProfile: false, termsVersion: "2026-01" },
        };

        // apply: chỉ STUDENT
        await expectIdorBlocked(apply(companyA.owner, chA.id, validApplyInput), ["FORBIDDEN"]);
        await expectIdorBlocked(apply(school, chA.id, validApplyInput), ["FORBIDDEN"]);

        // withdraw: sinh viên khác → NOT_FOUND; công ty / nhà trường → FORBIDDEN
        await expectIdorBlocked(withdraw(studentB, appA.id), ["NOT_FOUND"]);
        await expectIdorBlocked(withdraw(companyA.owner, appA.id), ["FORBIDDEN"]);
        await expectIdorBlocked(withdraw(school, appA.id), ["FORBIDDEN"]);

        // shortlist: công ty khác → NOT_FOUND; REVIEWER / STUDENT / SCHOOL → FORBIDDEN
        await expectIdorBlocked(shortlist(companyB.owner, chA.id, [appA.id]), ["NOT_FOUND"]);
        await expectIdorBlocked(shortlist(companyA.reviewer, chA.id, [appA.id]), ["FORBIDDEN"]);
        await expectIdorBlocked(shortlist(studentA, chA.id, [appA.id]), ["FORBIDDEN"]);
        await expectIdorBlocked(shortlist(school, chA.id, [appA.id]), ["FORBIDDEN"]);

        // rejectApplications: công ty khác → NOT_FOUND; REVIEWER / STUDENT / SCHOOL → FORBIDDEN
        const reason = "Hồ sơ chưa đáp ứng đủ yêu cầu kỹ thuật của vị trí.";
        await expectIdorBlocked(rejectApplications(companyB.owner, chA.id, [appA.id], reason), ["NOT_FOUND"]);
        await expectIdorBlocked(rejectApplications(companyA.reviewer, chA.id, [appA.id], reason), ["FORBIDDEN"]);
        await expectIdorBlocked(rejectApplications(studentA, chA.id, [appA.id], reason), ["FORBIDDEN"]);
        await expectIdorBlocked(rejectApplications(school, chA.id, [appA.id], reason), ["FORBIDDEN"]);

        // listApplicants: công ty khác → NOT_FOUND; STUDENT → FORBIDDEN
        await expectIdorBlocked(listApplicants(companyB.owner, chA.id, { sort: "applied", limit: 25 }), ["NOT_FOUND"]);
        await expectIdorBlocked(listApplicants(studentA, chA.id, { sort: "applied", limit: 25 }), ["FORBIDDEN"]);

        // getApplicationDetail: sinh viên khác và công ty khác → NOT_FOUND
        await expectIdorBlocked(getApplicationDetail(studentB, appA.id), ["NOT_FOUND"]);
        await expectIdorBlocked(getApplicationDetail(companyB.owner, appA.id), ["NOT_FOUND"]);

        // Kiểm tra DB không đổi
        const [appAfter] = await db.select().from(schema.applications).where(eq(schema.applications.id, appA.id));
        expect(appAfter!.status).toBe("APPLIED");
        expect(appAfter!.shortlistedAt).toBeNull();
        expect(appAfter!.statusReason).toBeNull();
    });
});

describe("IDOR & phân quyền chéo — module submission", () => {
    it("sinh viên khác, công ty khác và vai trò sai không thể nộp bài hay xem bài nộp của sinh viên A", async () => {
        const companyA = await makeCompany();
        const companyB = await makeCompany();
        const studentA = await makeStudent();
        const studentB = await makeStudent();
        const school = await makeSchoolStaff();

        const { challenge: chA } = await makeChallenge({
            companyId: companyA.companyId,
            createdBy: companyA.owner.id,
            status: "IN_PROGRESS",
        });
        const appA = await makeApplication(chA.id, studentA, "SHORTLISTED");
        await makeSubmission(appA.id, 1);

        const input = {
            repoUrl: "https://github.com/attacker/fake-repo",
            demoUrl: null,
            videoUrl: null,
            notes: "Nộp hộ trái phép",
            files: [],
        };

        // submitWork
        await expectIdorBlocked(submitWork(studentB, appA.id, input), ["NOT_FOUND"]);
        await expectIdorBlocked(submitWork(companyA.owner, appA.id, input), ["FORBIDDEN"]);
        await expectIdorBlocked(submitWork(school, appA.id, input), ["FORBIDDEN"]);

        // listSubmissionVersions: sinh viên khác và công ty khác → NOT_FOUND; công ty A trước GRADING → FORBIDDEN
        await expectIdorBlocked(listSubmissionVersions(studentB, appA.id), ["NOT_FOUND"]);
        await expectIdorBlocked(listSubmissionVersions(companyB.owner, appA.id), ["NOT_FOUND"]);
        await expectIdorBlocked(listSubmissionVersions(companyA.owner, appA.id), ["FORBIDDEN"]);

        // Kiểm tra DB không có phiên bản mới nào được tạo
        const subs = await db.select().from(schema.submissions).where(eq(schema.submissions.applicationId, appA.id));
        expect(subs).toHaveLength(1);
    });
});

describe("IDOR & phân quyền chéo — module grading & appeals", () => {
    it("công ty khác, grader không được phân công, sinh viên khác và vai trò sai bị chặn ở mọi hàm chấm điểm, công bố và phúc tra", async () => {
        const companyA = await makeCompany();
        const companyB = await makeCompany();
        const studentA = await makeStudent();
        const studentB = await makeStudent();
        const school = await makeSchoolStaff();

        // Setup bài toán đang GRADING với đơn đã nộp và phân công cho companyA.reviewer
        const { challenge: chGrading, criteria } = await makeChallenge({
            companyId: companyA.companyId,
            createdBy: companyA.owner.id,
            status: "GRADING",
            slots: 5,
            positions: 1,
        });
        const appSubmitted = await makeApplication(chGrading.id, studentA, "SUBMITTED");
        await makeSubmission(appSubmitted.id, 1);

        // Chèn trực tiếp assignment cho reviewer của companyA để cô lập test IDOR
        await db.insert(schema.gradingAssignments).values({
            challengeId: chGrading.id,
            applicationId: appSubmitted.id,
            graderId: companyA.reviewer.id,
            status: "PENDING",
        });

        const scoreInput = {
            entries: [{ criterionId: criteria[0]!.id, score: 9, comment: "Chấm trái phép" }],
        };

        // assignGraders
        await expectIdorBlocked(assignGraders(companyB.owner, chGrading.id, [companyB.reviewer.id]), ["NOT_FOUND"]);
        await expectIdorBlocked(assignGraders(companyA.reviewer, chGrading.id, [companyA.reviewer2.id]), ["FORBIDDEN"]);
        await expectIdorBlocked(assignGraders(studentA, chGrading.id, [companyA.reviewer2.id]), ["FORBIDDEN"]);

        // saveScores
        await expectIdorBlocked(saveScores(companyB.reviewer, appSubmitted.id, scoreInput), ["NOT_FOUND", "FORBIDDEN"]);
        await expectIdorBlocked(saveScores(companyA.reviewer2, appSubmitted.id, scoreInput), ["FORBIDDEN"]);
        await expectIdorBlocked(saveScores(studentA, appSubmitted.id, scoreInput), ["FORBIDDEN"]);

        // finishAssignment
        await expectIdorBlocked(finishAssignment(companyB.reviewer, appSubmitted.id), ["NOT_FOUND", "FORBIDDEN"]);
        await expectIdorBlocked(finishAssignment(companyA.reviewer2, appSubmitted.id), ["FORBIDDEN"]);
        await expectIdorBlocked(finishAssignment(studentA, appSubmitted.id), ["FORBIDDEN"]);

        // getRanking
        await expectIdorBlocked(getRanking(companyB.owner, chGrading.id), ["NOT_FOUND"]);
        await expectIdorBlocked(getRanking(studentA, chGrading.id), ["FORBIDDEN"]);

        // selectCandidates
        await expectIdorBlocked(selectCandidates(companyB.owner, chGrading.id, [appSubmitted.id]), ["NOT_FOUND"]);
        await expectIdorBlocked(selectCandidates(companyA.reviewer, chGrading.id, [appSubmitted.id]), ["FORBIDDEN"]);
        await expectIdorBlocked(selectCandidates(studentA, chGrading.id, [appSubmitted.id]), ["FORBIDDEN"]);

        // publishResults
        await expectIdorBlocked(publishResults(companyB.owner, chGrading.id), ["NOT_FOUND"]);
        await expectIdorBlocked(publishResults(companyA.reviewer, chGrading.id), ["FORBIDDEN"]);
        await expectIdorBlocked(publishResults(studentA, chGrading.id), ["FORBIDDEN"]);

        // Kiểm tra DB bài toán GRADING không thay đổi
        const scoreRows = await db.select().from(schema.scores).where(eq(schema.scores.applicationId, appSubmitted.id));
        expect(scoreRows).toHaveLength(0);
        const [chAfter] = await db.select().from(schema.challenges).where(eq(schema.challenges.id, chGrading.id));
        expect(chAfter!.status).toBe("GRADING");

        // Setup bài toán đã CLOSED + results + appeal để test IDOR trên getStudentResult, submitAppeal, replyAppeal, resolveAppeal
        const publishAt = new Date("2026-07-10T10:00:00.000Z");
        const { challenge: chClosed } = await makeChallenge({
            companyId: companyA.companyId,
            createdBy: companyA.owner.id,
            status: "CLOSED",
        });
        await db.update(schema.challenges).set({ resultsPublishedAt: publishAt }).where(eq(schema.challenges.id, chClosed.id));

        const appClosed = await makeApplication(chClosed.id, studentA, "NOT_SELECTED");
        await makeSubmission(appClosed.id, 1);
        await db.insert(schema.results).values({
            applicationId: appClosed.id,
            challengeId: chClosed.id,
            total: "7.50",
            rank: 1,
            breakdown: [],
            gradersCount: 1,
            feedback: "Nhận xét riêng tư",
            publishedAt: publishAt,
        });
        const [appealA] = await db
            .insert(schema.appeals)
            .values({
                applicationId: appClosed.id,
                challengeId: chClosed.id,
                reason: "Phúc tra của sinh viên A",
                status: "OPEN",
            })
            .returning();

        // getStudentResult
        await expectIdorBlocked(getStudentResult(studentB, appClosed.id), ["NOT_FOUND"]);
        await expectIdorBlocked(getStudentResult(companyB.owner, appClosed.id), ["NOT_FOUND", "FORBIDDEN"]);

        // submitAppeal
        const appealClock = { now: new Date(publishAt.getTime() + 86_400_000) };
        await expectIdorBlocked(submitAppeal(studentB, appClosed.id, "Phúc tra giả mạo", appealClock), ["NOT_FOUND"]);
        await expectIdorBlocked(submitAppeal(companyA.owner, appClosed.id, "Công ty gửi hộ", appealClock), ["FORBIDDEN"]);

        // replyAppeal
        await expectIdorBlocked(replyAppeal(companyB.owner, appealA!.id, "Trả lời hộ công ty A"), ["NOT_FOUND"]);
        await expectIdorBlocked(replyAppeal(studentA, appealA!.id, "Sinh viên tự trả lời"), ["FORBIDDEN"]);
        await expectIdorBlocked(replyAppeal(school, appealA!.id, "Nhà trường gọi nhầm hàm"), ["FORBIDDEN"]);

        // resolveAppeal
        await expectIdorBlocked(resolveAppeal(companyA.owner, appealA!.id, "UPHELD", "Tự chốt"), ["FORBIDDEN"]);
        await expectIdorBlocked(resolveAppeal(companyB.owner, appealA!.id, "UPHELD", "Công ty khác chốt"), ["FORBIDDEN"]);
        await expectIdorBlocked(resolveAppeal(studentA, appealA!.id, "ADJUSTED", "Sinh viên tự chốt"), ["FORBIDDEN"]);

        // Kiểm tra DB appeal không thay đổi
        const [appealAfter] = await db.select().from(schema.appeals).where(eq(schema.appeals.id, appealA!.id));
        expect(appealAfter!.status).toBe("OPEN");
        expect(appealAfter!.companyReply).toBeNull();
        expect(appealAfter!.resolution).toBeNull();
    });
});
