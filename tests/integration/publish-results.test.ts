import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/lib/db";
import { AppError, type ErrorCode } from "@/modules/common/errors";
import { SETTING_DEFAULTS } from "@/modules/common/settings";
import {
    assignGraders,
    finishAssignment,
    getRanking,
    getStudentResult,
    publishResults,
    saveScores,
    selectCandidates,
} from "@/modules/grading/service";
import { makeApplication, makeChallenge, makeCompany, makeSchoolStaff, makeStudent, makeSubmission } from "./factories";

const DAY_MS = 86_400_000;

async function expectAppError(promise: Promise<unknown>, code: ErrorCode): Promise<AppError> {
    try {
        await promise;
        expect.fail(`Kỳ vọng ném AppError(${code}) nhưng lời gọi đã thành công`);
    } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).code).toBe(code);
        return err as AppError;
    }
}

/** Tạo ứng viên đã nộp và chấm xong điểm cho bài toán GRADING. */
async function createGradedApplicant(params: {
    challengeId: string;
    criteriaIds: string[];
    company: Awaited<ReturnType<typeof makeCompany>>;
    scores: number[];
    submittedAt?: Date;
    retainConsent?: boolean;
    statusOverride?: "GRADED" | "INTERVIEW";
    repoUrl?: string;
}) {
    const student = await makeStudent();
    const app = await makeApplication(params.challengeId, student, "SUBMITTED");
    if (params.submittedAt || params.retainConsent !== undefined) {
        await db
            .update(schema.applications)
            .set({
                ...(params.submittedAt ? { submittedAt: params.submittedAt } : {}),
                ...(params.retainConsent !== undefined ? { retainConsent: params.retainConsent } : {}),
            })
            .where(eq(schema.applications.id, app.id));
    }
    const sub = await makeSubmission(app.id, 1);
    if (params.repoUrl) {
        await db.update(schema.submissions).set({ repoUrl: params.repoUrl }).where(eq(schema.submissions.id, sub.id));
    }

    await assignGraders(params.company.owner, params.challengeId, [params.company.reviewer.id]);
    await saveScores(params.company.reviewer, app.id, {
        entries: params.scores.map((score, i) => ({
            criterionId: params.criteriaIds[i]!,
            score,
            comment: `Nhận xét tiêu chí ${i + 1}`,
        })),
    });
    await finishAssignment(params.company.reviewer, app.id);

    if (params.statusOverride === "INTERVIEW") {
        await db.update(schema.applications).set({ status: "INTERVIEW" }).where(eq(schema.applications.id, app.id));
    }
    return { student, app };
}

describe("selectCandidates — chọn ứng viên trúng tuyển", () => {
    it("OWNER/RECRUITER chọn đơn GRADED và INTERVIEW trong hạn mức positions, ghi lịch sử và audit_logs", async () => {
        const company = await makeCompany();
        const { challenge, criteria } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
            slots: 5,
            positions: 2,
        });
        const cIds = criteria.map((c) => c.id);
        const a1 = await createGradedApplicant({ challengeId: challenge.id, criteriaIds: cIds, company, scores: [9, 9, 9, 9] });
        const a2 = await createGradedApplicant({
            challengeId: challenge.id,
            criteriaIds: cIds,
            company,
            scores: [8, 8, 8, 8],
            statusOverride: "INTERVIEW",
        });

        const res = await selectCandidates(company.recruiter, challenge.id, [a1.app.id, a2.app.id]);
        expect(res).toEqual({ selected: 2 });

        const rows = await db.select().from(schema.applications).where(eq(schema.applications.challengeId, challenge.id));
        expect(rows.every((r) => r.status === "SELECTED")).toBe(true);

        const history = await db
            .select()
            .from(schema.applicationStatusHistory)
            .where(eq(schema.applicationStatusHistory.applicationId, a1.app.id));
        expect(history.some((h) => h.fromStatus === "GRADED" && h.toStatus === "SELECTED")).toBe(true);

        const audits = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.actorId, company.recruiter.id));
        expect(audits.length).toBeGreaterThanOrEqual(1);
    });

    it("vượt quá positions → QUOTA_EXCEEDED và rollback toàn bộ (all-or-nothing)", async () => {
        const company = await makeCompany();
        const { challenge, criteria } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
            slots: 5,
            positions: 2,
        });
        const cIds = criteria.map((c) => c.id);
        const a1 = await createGradedApplicant({ challengeId: challenge.id, criteriaIds: cIds, company, scores: [9, 9, 9, 9] });
        const a2 = await createGradedApplicant({ challengeId: challenge.id, criteriaIds: cIds, company, scores: [8, 8, 8, 8] });
        const a3 = await createGradedApplicant({ challengeId: challenge.id, criteriaIds: cIds, company, scores: [7, 7, 7, 7] });

        await expectAppError(
            selectCandidates(company.owner, challenge.id, [a1.app.id, a2.app.id, a3.app.id]),
            "QUOTA_EXCEEDED",
        );

        const rows = await db.select().from(schema.applications).where(eq(schema.applications.challengeId, challenge.id));
        expect(rows.every((r) => r.status === "GRADED")).toBe(true);

        // Chọn 1 trước, rồi chọn thêm 2 vượt tổng 2 → vẫn giữ 1 người ban đầu
        await selectCandidates(company.owner, challenge.id, [a1.app.id]);
        await expectAppError(selectCandidates(company.owner, challenge.id, [a2.app.id, a3.app.id]), "QUOTA_EXCEEDED");

        const after = await db.select().from(schema.applications).where(eq(schema.applications.challengeId, challenge.id));
        expect(after.filter((r) => r.status === "SELECTED").map((r) => r.id)).toEqual([a1.app.id]);
    });

    it("đơn không ở trạng thái GRADED/INTERVIEW (ví dụ SUBMITTED, SHORTLISTED) → INVALID_TRANSITION và rollback cả lô", async () => {
        const company = await makeCompany();
        const { challenge, criteria } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
            slots: 5,
            positions: 3,
        });
        const cIds = criteria.map((c) => c.id);
        const graded = await createGradedApplicant({ challengeId: challenge.id, criteriaIds: cIds, company, scores: [9, 9, 9, 9] });
        const sSub = await makeStudent();
        const appSub = await makeApplication(challenge.id, sSub, "SUBMITTED");

        await expectAppError(
            selectCandidates(company.owner, challenge.id, [graded.app.id, appSub.id]),
            "INVALID_TRANSITION",
        );

        const [checkGraded] = await db.select().from(schema.applications).where(eq(schema.applications.id, graded.app.id));
        expect(checkGraded!.status).toBe("GRADED");
    });

    it("chặn REVIEWER, STUDENT, SCHOOL (FORBIDDEN) và công ty khác (NOT_FOUND)", async () => {
        const company = await makeCompany();
        const otherCompany = await makeCompany();
        const school = await makeSchoolStaff();
        const { challenge, criteria } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
            slots: 3,
            positions: 1,
        });
        const graded = await createGradedApplicant({
            challengeId: challenge.id,
            criteriaIds: criteria.map((c) => c.id),
            company,
            scores: [8, 8, 8, 8],
        });

        await expectAppError(selectCandidates(company.reviewer, challenge.id, [graded.app.id]), "FORBIDDEN");
        await expectAppError(selectCandidates(graded.student, challenge.id, [graded.app.id]), "FORBIDDEN");
        await expectAppError(selectCandidates(school, challenge.id, [graded.app.id]), "FORBIDDEN");
        await expectAppError(selectCandidates(otherCompany.owner, challenge.id, [graded.app.id]), "NOT_FOUND");
    });
});

describe("publishResults — công bố kết quả, xếp hạng và thời hạn lưu dữ liệu", () => {
    it("còn đơn SUBMITTED chưa chấm xong → VALIDATION nêu số lượng và không thay đổi trạng thái bài toán", async () => {
        const company = await makeCompany();
        const { challenge, criteria } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
            slots: 5,
            positions: 1,
        });
        await createGradedApplicant({
            challengeId: challenge.id,
            criteriaIds: criteria.map((c) => c.id),
            company,
            scores: [8, 8, 8, 8],
        });
        const sPending1 = await makeStudent();
        const sPending2 = await makeStudent();
        await makeApplication(challenge.id, sPending1, "SUBMITTED");
        await makeApplication(challenge.id, sPending2, "SUBMITTED");

        const err = await expectAppError(publishResults(company.owner, challenge.id), "VALIDATION");
        expect(err.message).toContain("2");

        const [ch] = await db.select().from(schema.challenges).where(eq(schema.challenges.id, challenge.id));
        expect(ch!.status).toBe("GRADING");
        expect(ch!.resultsPublishedAt).toBeNull();
    });

    it("công bố kết quả đầy đủ: competition ranking, NOT_SELECTED, CLOSED, retentionExpiresAt đúng, thông báo từng sinh viên, chỉ 1 lần", async () => {
        const company = await makeCompany();
        const { challenge, criteria } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
            slots: 6,
            positions: 1,
        });
        const cIds = criteria.map((c) => c.id);
        const sameSubmitTime = new Date("2026-07-05T10:00:00.000Z");

        // s1 và s2 đồng hạng 1 (cùng điểm, cùng thời điểm nộp); s1 được SELECTED (retainConsent=false), s2 không được chọn (retainConsent=false)
        // s3 hạng 3 (competition ranking), không được chọn nhưng retainConsent=true
        const a1 = await createGradedApplicant({
            challengeId: challenge.id,
            criteriaIds: cIds,
            company,
            scores: [9, 9, 9, 9],
            submittedAt: sameSubmitTime,
            retainConsent: false,
        });
        const a2 = await createGradedApplicant({
            challengeId: challenge.id,
            criteriaIds: cIds,
            company,
            scores: [9, 9, 9, 9],
            submittedAt: sameSubmitTime,
            retainConsent: false,
        });
        const a3 = await createGradedApplicant({
            challengeId: challenge.id,
            criteriaIds: cIds,
            company,
            scores: [7, 7, 7, 7],
            submittedAt: new Date("2026-07-05T11:00:00.000Z"),
            retainConsent: true,
        });

        await selectCandidates(company.owner, challenge.id, [a1.app.id]);

        const publishAt = new Date("2026-07-10T08:00:00.000Z");
        const feedback = {
            [a1.app.id]: "Xuất sắc! Chúc mừng bạn trúng tuyển.",
            [a2.app.id]: "Bài làm rất tốt, hẹn gặp ở đợt sau.",
            [a3.app.id]: "Cần bổ sung thêm kiểm thử tự động.",
        };

        const pubRes = await publishResults(company.owner, challenge.id, feedback, { now: publishAt });
        expect(pubRes.published).toBe(3);

        // Kiểm tra challenge → CLOSED + resultsPublishedAt
        const [ch] = await db.select().from(schema.challenges).where(eq(schema.challenges.id, challenge.id));
        expect(ch!.status).toBe("CLOSED");
        expect(ch!.resultsPublishedAt?.getTime()).toBe(publishAt.getTime());

        // Kiểm tra trạng thái đơn và retentionExpiresAt = publishedAt + (appeal.windowDays + retention.days) ngày
        const expectedRetentionMs =
            publishAt.getTime() + (SETTING_DEFAULTS["appeal.windowDays"] + SETTING_DEFAULTS["retention.days"]) * DAY_MS;

        const [app1Row] = await db.select().from(schema.applications).where(eq(schema.applications.id, a1.app.id));
        const [app2Row] = await db.select().from(schema.applications).where(eq(schema.applications.id, a2.app.id));
        const [app3Row] = await db.select().from(schema.applications).where(eq(schema.applications.id, a3.app.id));

        expect(app1Row!.status).toBe("SELECTED");
        expect(app1Row!.retentionExpiresAt).toBeNull(); // SELECTED không bị đặt hạn xóa

        expect(app2Row!.status).toBe("NOT_SELECTED");
        expect(app2Row!.retentionExpiresAt).not.toBeNull();
        expect(app2Row!.retentionExpiresAt!.getTime()).toBe(expectedRetentionMs);

        expect(app3Row!.status).toBe("NOT_SELECTED");
        expect(app3Row!.retentionExpiresAt).toBeNull(); // retainConsent=true không đặt hạn xóa

        // Kiểm tra results: competition ranking (1, 1, 3), publishedAt, feedback
        const resRows = await db.select().from(schema.results).where(eq(schema.results.challengeId, challenge.id));
        const byApp = new Map(resRows.map((r) => [r.applicationId, r]));
        expect(byApp.get(a1.app.id)!.rank).toBe(1);
        expect(byApp.get(a2.app.id)!.rank).toBe(1);
        expect(byApp.get(a3.app.id)!.rank).toBe(3);
        expect(byApp.get(a1.app.id)!.feedback).toBe(feedback[a1.app.id]);
        expect(byApp.get(a2.app.id)!.publishedAt?.getTime()).toBe(publishAt.getTime());

        // Kiểm tra thông báo cho từng sinh viên
        for (const st of [a1.student, a2.student, a3.student]) {
            const notifs = await db.select().from(schema.notifications).where(eq(schema.notifications.userId, st.id));
            expect(notifs.some((n) => n.type === "RESULT_PUBLISHED")).toBe(true);
        }

        // Kiểm tra audit_logs
        const audits = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.actorId, company.owner.id));
        expect(audits.length).toBeGreaterThanOrEqual(1);

        // Công bố lần hai → INVALID_TRANSITION
        await expectAppError(publishResults(company.owner, challenge.id, {}, { now: publishAt }), "INVALID_TRANSITION");
    });

    it("điểm AI (match_scores) KHÔNG ảnh hưởng đến thứ hạng trong getRanking và publishResults", async () => {
        const company = await makeCompany();
        const { challenge, criteria } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
            slots: 5,
            positions: 1,
        });
        const cIds = criteria.map((c) => c.id);

        const highGraded = await createGradedApplicant({
            challengeId: challenge.id,
            criteriaIds: cIds,
            company,
            scores: [9, 9, 9, 9],
        });
        const lowGraded = await createGradedApplicant({
            challengeId: challenge.id,
            criteriaIds: cIds,
            company,
            scores: [5, 5, 5, 5],
        });

        // Chèn match_scores: người điểm chấm thấp có điểm AI rất cao (99), người điểm chấm cao có điểm AI rất thấp (10)
        const baseMatch = {
            components: { required: 90, content: 90, preferred: 90, conditions: 90 },
            explanation: { components: [], matchedSkills: [], missingSkills: [], actions: [], missingData: [] },
            algorithmVersion: 1,
            modelVersion: "test-v1",
            inputHash: "hash-test",
        };
        await db.insert(schema.matchScores).values([
            {
                challengeId: challenge.id,
                studentId: lowGraded.student.studentId!,
                applicationId: lowGraded.app.id,
                kind: "SNAPSHOT",
                fitScore: 99,
                potentialScore: 99,
                ...baseMatch,
            },
            {
                challengeId: challenge.id,
                studentId: highGraded.student.studentId!,
                applicationId: highGraded.app.id,
                kind: "SNAPSHOT",
                fitScore: 10,
                potentialScore: 10,
                ...baseMatch,
            },
        ]);

        const ranking = await getRanking(company.owner, challenge.id);
        expect(ranking[0]!.applicationId).toBe(highGraded.app.id);
        expect(ranking[0]!.rank).toBe(1);
        expect(ranking[1]!.applicationId).toBe(lowGraded.app.id);
        expect(ranking[1]!.rank).toBe(2);

        await publishResults(company.owner, challenge.id, {}, { now: new Date("2026-07-10T08:00:00.000Z") });
        const [rHigh] = await db.select().from(schema.results).where(eq(schema.results.applicationId, highGraded.app.id));
        const [rLow] = await db.select().from(schema.results).where(eq(schema.results.applicationId, lowGraded.app.id));
        expect(rHigh!.rank).toBe(1);
        expect(rLow!.rank).toBe(2);
    });
});

describe("getStudentResult — xem kết quả công bố của sinh viên", () => {
    it("trước khi công bố → FORBIDDEN; sau khi công bố trả đủ điểm, phân bố ẩn danh và không lộ thông tin người khác", async () => {
        const company = await makeCompany();
        const { challenge, criteria } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
            slots: 5,
            positions: 1,
        });
        const cIds = criteria.map((c) => c.id);

        const a1 = await createGradedApplicant({
            challengeId: challenge.id,
            criteriaIds: cIds,
            company,
            scores: [9, 8.5, 9, 8],
            repoUrl: "https://github.com/secret-owner-1/private-solution-1",
        });
        const a2 = await createGradedApplicant({
            challengeId: challenge.id,
            criteriaIds: cIds,
            company,
            scores: [7, 7, 7, 7],
            repoUrl: "https://github.com/secret-owner-2/private-solution-2",
        });
        const a3 = await createGradedApplicant({
            challengeId: challenge.id,
            criteriaIds: cIds,
            company,
            scores: [5, 6, 5.5, 6],
            repoUrl: "https://github.com/secret-owner-3/private-solution-3",
        });

        // Trước công bố → FORBIDDEN
        await expectAppError(getStudentResult(a1.student, a1.app.id), "FORBIDDEN");

        const publishAt = new Date("2026-07-12T09:00:00.000Z");
        await publishResults(
            company.owner,
            challenge.id,
            { [a1.app.id]: "Nhận xét chi tiết cho ứng viên 1" },
            { now: publishAt },
        );

        // Sinh viên chủ đơn xem được kết quả
        const result = await getStudentResult(a1.student, a1.app.id);
        expect(result).toBeDefined();

        // Kiểm tra không lộ tên, email, id, applicationId hay repoUrl của sinh viên khác
        const serialized = JSON.stringify(result);
        for (const other of [a2, a3]) {
            expect(serialized).not.toContain(other.student.name);
            expect(serialized).not.toContain(other.student.email);
            expect(serialized).not.toContain(other.student.id);
            expect(serialized).not.toContain(other.student.studentId!);
            expect(serialized).not.toContain(other.app.id);
        }
        expect(serialized).not.toContain("secret-owner-2");
        expect(serialized).not.toContain("secret-owner-3");

        // Kiểm tra có phân bố điểm ẩn danh với tổng số đếm bằng đúng số người nộp (3)
        const distCandidate = Object.values(result).find(
            (v) =>
                Array.isArray(v) &&
                v.length > 0 &&
                (typeof v[0] === "number" ||
                    (typeof v[0] === "object" && v[0] !== null && ("count" in v[0] || "value" in v[0]))),
        );
        expect(distCandidate).toBeDefined();
        if (Array.isArray(distCandidate)) {
            const sum = distCandidate.reduce((acc: number, item: unknown) => {
                if (typeof item === "number") return acc + item;
                if (typeof item === "object" && item !== null) {
                    const obj = item as Record<string, unknown>;
                    const num = typeof obj.count === "number" ? obj.count : typeof obj.value === "number" ? obj.value : 0;
                    return acc + num;
                }
                return acc;
            }, 0);
            expect(sum).toBe(3);
        }

        // Sinh viên khác xem đơn của a1 → NOT_FOUND
        await expectAppError(getStudentResult(a2.student, a1.app.id), "NOT_FOUND");
    });
});
