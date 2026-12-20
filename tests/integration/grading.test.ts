import { and, eq } from "drizzle-orm";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/lib/db";
import { AppError, type ErrorCode } from "@/modules/common/errors";
import { saveScoresSchema, scoreEntrySchema } from "@/modules/grading/dto";
import { aggregateScores, rankSubmissions, type CriterionDef, type RankInput } from "@/modules/grading/scoring";
import { assignGraders, finishAssignment, getRanking, saveScores } from "@/modules/grading/service";
import { makeApplication, makeChallenge, makeCompany, makeSchoolStaff, makeStudent, makeSubmission } from "./factories";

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

async function setupGradingChallenge(opts: {
    criteria?: { name: string; weight: number }[];
    positions?: number;
    slots?: number;
} = {}) {
    const company = await makeCompany();
    const { challenge, criteria } = await makeChallenge({
        companyId: company.companyId,
        createdBy: company.owner.id,
        status: "GRADING",
        slots: opts.slots ?? 5,
        positions: opts.positions ?? 2,
        criteria: opts.criteria ?? [
            { name: "Chất lượng mã", weight: 40 },
            { name: "Đúng yêu cầu", weight: 30 },
            { name: "Kiến trúc", weight: 20 },
            { name: "Báo cáo", weight: 10 },
        ],
    });
    return { company, challenge, criteria };
}

describe("scoreEntrySchema & saveScoresSchema — kiểm tra dữ liệu đầu vào chấm điểm", () => {
    const validUuid = "01950000-0000-7000-8000-000000000001";

    it("chấp nhận điểm từ 0 đến 10 theo bước 0,5 và nhận xét Unicode", () => {
        for (const score of [0, 0.5, 5, 7.5, 9.5, 10]) {
            const parsed = scoreEntrySchema.safeParse({
                criterionId: validUuid,
                score,
                comment: "Mã nguồn sạch, có xử lý trường hợp biên rõ ràng.",
            });
            expect(parsed.success).toBe(true);
        }
    });

    it("từ chối điểm lẻ không theo bước 0,5 (7.3), âm (-1, -0.5) hoặc lớn hơn 10 (10.5)", () => {
        for (const score of [7.3, -1, -0.5, 10.5, 11, 0.25]) {
            const parsed = scoreEntrySchema.safeParse({
                criterionId: validUuid,
                score,
                comment: "",
            });
            expect(parsed.success).toBe(false);
        }
    });

    it("từ chối danh sách điểm rỗng hoặc vượt quá 8 tiêu chí", () => {
        expect(saveScoresSchema.safeParse({ entries: [] }).success).toBe(false);
        const nineEntries = Array.from({ length: 9 }, () => ({
            criterionId: validUuid,
            score: 8,
            comment: "",
        }));
        expect(saveScoresSchema.safeParse({ entries: nineEntries }).success).toBe(false);
    });
});

describe("assignGraders — phân công người chấm bài", () => {
    it("OWNER và RECRUITER phân công OWNER/REVIEWER của công ty thành công cho các đơn SUBMITTED trở đi, ghi DB, thông báo và audit_logs", async () => {
        const { company, challenge } = await setupGradingChallenge();
        const sSubmitted = await makeStudent();
        const sGraded = await makeStudent();
        const sShortlisted = await makeStudent();
        const sApplied = await makeStudent();
        const sForfeited = await makeStudent();

        const appSubmitted = await makeApplication(challenge.id, sSubmitted, "SUBMITTED");
        await makeSubmission(appSubmitted.id, 1);
        const appGraded = await makeApplication(challenge.id, sGraded, "GRADED");
        await makeSubmission(appGraded.id, 1);
        const appShortlisted = await makeApplication(challenge.id, sShortlisted, "SHORTLISTED");
        const appApplied = await makeApplication(challenge.id, sApplied, "APPLIED");
        const appForfeited = await makeApplication(challenge.id, sForfeited, "FORFEITED");

        const res1 = await assignGraders(company.owner, challenge.id, [company.reviewer.id, company.owner.id]);
        expect(res1.assigned).toBe(4); // 2 đơn (SUBMITTED, GRADED) × 2 người chấm

        const rows = await db
            .select()
            .from(schema.gradingAssignments)
            .where(eq(schema.gradingAssignments.challengeId, challenge.id));
        expect(rows).toHaveLength(4);
        expect(rows.every((r) => r.status === "PENDING")).toBe(true);

        const assignedAppIds = new Set(rows.map((r) => r.applicationId));
        expect(assignedAppIds.has(appSubmitted.id)).toBe(true);
        expect(assignedAppIds.has(appGraded.id)).toBe(true);
        expect(assignedAppIds.has(appShortlisted.id)).toBe(false);
        expect(assignedAppIds.has(appApplied.id)).toBe(false);
        expect(assignedAppIds.has(appForfeited.id)).toBe(false);

        // Kiểm tra thông báo và audit_logs
        const notifs = await db
            .select()
            .from(schema.notifications)
            .where(eq(schema.notifications.userId, company.reviewer.id));
        expect(notifs.some((n) => n.type === "GRADING_ASSIGNED")).toBe(true);

        const audits = await db
            .select()
            .from(schema.auditLogs)
            .where(eq(schema.auditLogs.actorId, company.owner.id));
        expect(audits.length).toBeGreaterThanOrEqual(1);

        // RECRUITER phân công thêm reviewer2
        const res2 = await assignGraders(company.recruiter, challenge.id, [company.reviewer2.id]);
        expect(res2.assigned).toBe(2);
    });

    it("idempotent: gọi assignGraders lặp lại với cùng danh sách không tạo bản ghi trùng", async () => {
        const { company, challenge } = await setupGradingChallenge();
        const student = await makeStudent();
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);

        const first = await assignGraders(company.owner, challenge.id, [company.reviewer.id, company.reviewer2.id]);
        expect(first.assigned).toBe(2);

        const second = await assignGraders(company.owner, challenge.id, [company.reviewer.id, company.reviewer2.id]);
        expect(second.assigned).toBe(0);

        const rows = await db
            .select()
            .from(schema.gradingAssignments)
            .where(eq(schema.gradingAssignments.applicationId, app.id));
        expect(rows).toHaveLength(2);
    });

    it("chặn REVIEWER, STUDENT, SCHOOL gọi assignGraders (FORBIDDEN) và công ty khác (NOT_FOUND)", async () => {
        const { company, challenge } = await setupGradingChallenge();
        const otherCompany = await makeCompany();
        const student = await makeStudent();
        const school = await makeSchoolStaff();

        await expectAppError(assignGraders(company.reviewer, challenge.id, [company.reviewer.id]), "FORBIDDEN");
        await expectAppError(assignGraders(student, challenge.id, [company.reviewer.id]), "FORBIDDEN");
        await expectAppError(assignGraders(school, challenge.id, [company.reviewer.id]), "FORBIDDEN");
        await expectAppError(assignGraders(otherCompany.owner, challenge.id, [otherCompany.reviewer.id]), "NOT_FOUND");
    });

    it("chặn grader không phải OWNER/REVIEWER của công ty (RECRUITER, người ngoài công ty, danh sách rỗng) → VALIDATION", async () => {
        const { company, challenge } = await setupGradingChallenge();
        const otherCompany = await makeCompany();
        const student = await makeStudent();
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);

        await expectAppError(assignGraders(company.owner, challenge.id, [company.recruiter.id]), "VALIDATION");
        await expectAppError(assignGraders(company.owner, challenge.id, [otherCompany.reviewer.id]), "VALIDATION");
        await expectAppError(assignGraders(company.owner, challenge.id, [student.id]), "VALIDATION");
        await expectAppError(assignGraders(company.owner, challenge.id, []), "VALIDATION");

        // Đảm bảo không có bản ghi phân công nào bị tạo khi lỗi
        const rows = await db
            .select()
            .from(schema.gradingAssignments)
            .where(eq(schema.gradingAssignments.challengeId, challenge.id));
        expect(rows).toHaveLength(0);
    });

    it("chặn phân công khi bài toán không ở trạng thái GRADING → INVALID_TRANSITION", async () => {
        const company = await makeCompany();
        for (const status of ["DRAFT", "OPEN", "IN_PROGRESS", "CLOSED"] as const) {
            const { challenge } = await makeChallenge({
                companyId: company.companyId,
                createdBy: company.owner.id,
                status,
            });
            await expectAppError(assignGraders(company.owner, challenge.id, [company.reviewer.id]), "INVALID_TRANSITION");
        }
    });
});

describe("saveScores — lưu điểm theo tiêu chí", () => {
    it("cho phép grader được phân công lưu một phần rồi ghi đè, lưu submissionVersion = phiên bản cuối", async () => {
        const { company, challenge, criteria } = await setupGradingChallenge();
        const student = await makeStudent();
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);
        await makeSubmission(app.id, 2);
        await makeSubmission(app.id, 3);

        await assignGraders(company.owner, challenge.id, [company.reviewer.id]);

        // Lưu một phần (2/4 tiêu chí)
        await saveScores(company.reviewer, app.id, {
            entries: [
                { criterionId: criteria[0]!.id, score: 7.5, comment: "Bản nháp nhận xét 1" },
                { criterionId: criteria[1]!.id, score: 8, comment: "Đáp ứng đủ yêu cầu" },
            ],
        });

        let saved = await db
            .select()
            .from(schema.scores)
            .where(and(eq(schema.scores.applicationId, app.id), eq(schema.scores.graderId, company.reviewer.id)));
        expect(saved).toHaveLength(2);
        expect(saved.every((s) => s.submissionVersion === 3)).toBe(true);

        // Ghi đè tiêu chí 0 và bổ sung tiêu chí 2, 3
        await saveScores(company.reviewer, app.id, {
            entries: [
                { criterionId: criteria[0]!.id, score: 8.5, comment: "Đã rà soát kỹ: mã rõ ràng, có kiểm thử." },
                { criterionId: criteria[2]!.id, score: 9, comment: "Kiến trúc tách lớp hợp lý" },
                { criterionId: criteria[3]!.id, score: 10, comment: "Báo cáo đầy đủ, tiếng Việt mạch lạc" },
            ],
        });

        saved = await db
            .select()
            .from(schema.scores)
            .where(and(eq(schema.scores.applicationId, app.id), eq(schema.scores.graderId, company.reviewer.id)));
        expect(saved).toHaveLength(4);
        const c0 = saved.find((s) => s.criterionId === criteria[0]!.id);
        expect(Number(c0!.score)).toBe(8.5);
        expect(c0!.comment).toBe("Đã rà soát kỹ: mã rõ ràng, có kiểm thử.");
        expect(saved.every((s) => s.submissionVersion === 3)).toBe(true);
    });

    it("chặn grader chưa được phân công, RECRUITER, STUDENT, SCHOOL → FORBIDDEN", async () => {
        const { company, challenge, criteria } = await setupGradingChallenge();
        const student = await makeStudent();
        const school = await makeSchoolStaff();
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);

        await assignGraders(company.owner, challenge.id, [company.reviewer.id]);
        const input = { entries: [{ criterionId: criteria[0]!.id, score: 8, comment: "Tốt" }] };

        await expectAppError(saveScores(company.reviewer2, app.id, input), "FORBIDDEN");
        await expectAppError(saveScores(company.recruiter, app.id, input), "FORBIDDEN");
        await expectAppError(saveScores(student, app.id, input), "FORBIDDEN");
        await expectAppError(saveScores(school, app.id, input), "FORBIDDEN");
    });

    it("chặn điểm sai quy cách (7.3, -1, 10.5) và tiêu chí không thuộc bài toán → VALIDATION", async () => {
        const { company, challenge, criteria } = await setupGradingChallenge();
        const { criteria: otherCriteria } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
        });
        const student = await makeStudent();
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);
        await assignGraders(company.owner, challenge.id, [company.reviewer.id]);

        for (const badScore of [7.3, -1, 10.5]) {
            await expectAppError(
                saveScores(company.reviewer, app.id, {
                    entries: [{ criterionId: criteria[0]!.id, score: badScore, comment: "" }],
                }),
                "VALIDATION",
            );
        }

        // Tiêu chí của bài toán khác
        await expectAppError(
            saveScores(company.reviewer, app.id, {
                entries: [{ criterionId: otherCriteria[0]!.id, score: 8, comment: "" }],
            }),
            "VALIDATION",
        );

        // Tiêu chí ngẫu nhiên không tồn tại
        await expectAppError(
            saveScores(company.reviewer, app.id, {
                entries: [{ criterionId: "01950000-0000-7000-8000-000000000999", score: 8, comment: "" }],
            }),
            "VALIDATION",
        );
    });

    it("chặn sửa điểm sau khi assignment đã DONE → CONFLICT", async () => {
        const { company, challenge, criteria } = await setupGradingChallenge();
        const student = await makeStudent();
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);
        await assignGraders(company.owner, challenge.id, [company.reviewer.id]);

        await saveScores(company.reviewer, app.id, {
            entries: criteria.map((c) => ({ criterionId: c.id, score: 8, comment: "Đạt" })),
        });
        await finishAssignment(company.reviewer, app.id);

        await expectAppError(
            saveScores(company.reviewer, app.id, {
                entries: [{ criterionId: criteria[0]!.id, score: 9, comment: "Sửa lại" }],
            }),
            "CONFLICT",
        );
    });
});

describe("finishAssignment — hoàn tất chấm điểm và tổng hợp kết quả", () => {
    it("thiếu tiêu chí → ném VALIDATION nêu rõ tiêu chí thiếu và giữ assignment ở PENDING", async () => {
        const { company, challenge, criteria } = await setupGradingChallenge();
        const student = await makeStudent();
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);
        await assignGraders(company.owner, challenge.id, [company.reviewer.id]);

        // Chỉ chấm 3/4 tiêu chí, thiếu tiêu chí cuối ("Báo cáo")
        await saveScores(company.reviewer, app.id, {
            entries: criteria.slice(0, 3).map((c) => ({ criterionId: c.id, score: 8, comment: "OK" })),
        });

        const err = await expectAppError(finishAssignment(company.reviewer, app.id), "VALIDATION");
        const mentionsMissing =
            err.message.includes(criteria[3]!.name) ||
            err.message.includes(criteria[3]!.id) ||
            Object.keys(err.fields ?? {}).some((k) => k.includes(criteria[3]!.id) || k.includes(criteria[3]!.name)) ||
            Object.values(err.fields ?? {}).some((v) => v.includes(criteria[3]!.name) || v.includes(criteria[3]!.id));
        expect(mentionsMissing).toBe(true);

        const [assign] = await db
            .select()
            .from(schema.gradingAssignments)
            .where(and(eq(schema.gradingAssignments.applicationId, app.id), eq(schema.gradingAssignments.graderId, company.reviewer.id)));
        expect(assign!.status).toBe("PENDING");
    });

    it("tính đúng tổng điểm theo trọng số [40,30,20,10]: [8,7,9,10] → 8.10 và [9,7,8,10] → 8.30", async () => {
        const { company, challenge, criteria } = await setupGradingChallenge({
            criteria: [
                { name: "Tiêu chí 1", weight: 40 },
                { name: "Tiêu chí 2", weight: 30 },
                { name: "Tiêu chí 3", weight: 20 },
                { name: "Tiêu chí 4", weight: 10 },
            ],
        });
        const s1 = await makeStudent();
        const s2 = await makeStudent();
        const app1 = await makeApplication(challenge.id, s1, "SUBMITTED");
        const app2 = await makeApplication(challenge.id, s2, "SUBMITTED");
        await makeSubmission(app1.id, 1);
        await makeSubmission(app2.id, 1);

        await assignGraders(company.owner, challenge.id, [company.reviewer.id]);

        // (40*8 + 30*7 + 20*9 + 10*10) / 100 = (320 + 210 + 180 + 100) / 100 = 8.10
        await saveScores(company.reviewer, app1.id, {
            entries: [8, 7, 9, 10].map((score, idx) => ({
                criterionId: criteria[idx]!.id,
                score,
                comment: "Nhận xét",
            })),
        });
        const r1 = await finishAssignment(company.reviewer, app1.id);
        expect(r1.appGraded).toBe(true);
        expect(r1.disagreements).toEqual([]);

        const [res1] = await db.select().from(schema.results).where(eq(schema.results.applicationId, app1.id));
        expect(res1).toBeDefined();
        expect(Number(res1!.total)).toBe(8.1);
        expect(res1!.gradersCount).toBe(1);

        // (40*9 + 30*7 + 20*8 + 10*10) / 100 = (360 + 210 + 160 + 100) / 100 = 8.30
        await saveScores(company.reviewer, app2.id, {
            entries: [9, 7, 8, 10].map((score, idx) => ({
                criterionId: criteria[idx]!.id,
                score,
                comment: "Nhận xét",
            })),
        });
        const r2 = await finishAssignment(company.reviewer, app2.id);
        expect(r2.appGraded).toBe(true);

        const [res2] = await db.select().from(schema.results).where(eq(schema.results.applicationId, app2.id));
        expect(Number(res2!.total)).toBe(8.3);
    });

    it("hai người chấm: đơn chỉ chuyển GRADED khi cả hai DONE, làm tròn half-up 2 chữ số và báo disagreements khi lệch >= 3 điểm", async () => {
        const { company, challenge, criteria } = await setupGradingChallenge({
            criteria: [
                { name: "C1", weight: 50 },
                { name: "C2", weight: 25 },
                { name: "C3", weight: 25 },
            ],
        });
        const student = await makeStudent();
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);

        await assignGraders(company.owner, challenge.id, [company.reviewer.id, company.reviewer2.id]);

        // Grader 1: [9.5, 8.0, 8.0]
        await saveScores(company.reviewer, app.id, {
            entries: [
                { criterionId: criteria[0]!.id, score: 9.5, comment: "Rất tốt" },
                { criterionId: criteria[1]!.id, score: 8.0, comment: "Ổn" },
                { criterionId: criteria[2]!.id, score: 8.0, comment: "Ổn" },
            ],
        });
        const f1 = await finishAssignment(company.reviewer, app.id);
        expect(f1.appGraded).toBe(false);

        // Đơn vẫn SUBMITTED vì reviewer2 chưa xong
        const [midApp] = await db.select().from(schema.applications).where(eq(schema.applications.id, app.id));
        expect(midApp!.status).toBe("SUBMITTED");

        // Grader 2: [6.0, 8.0, 5.5]
        // Lệch C1 = |9.5 - 6.0| = 3.5 (>= 3 → báo), C2 = 0, C3 = |8.0 - 5.5| = 2.5 (< 3 → không báo)
        // Trung bình chính xác:
        // C1: (9.5 + 6.0)/2 = 7.75 (weight 50 → 3.875)
        // C2: (8.0 + 8.0)/2 = 8.00 (weight 25 → 2.000)
        // C3: (8.0 + 5.5)/2 = 6.75 (weight 25 → 1.6875)
        // Tổng chính xác = 7.5625 → làm tròn half-up 2 chữ số = 7.56
        // Kiểm tra thêm trường hợp .xx5 chính xác bằng aggregateScores làm chuẩn đối chiếu:
        const expectedAgg = aggregateScores(
            criteria.map((c) => ({ id: c.id, weight: c.weight, position: c.position })),
            [
                { criterionId: criteria[0]!.id, graderId: company.reviewer.id, score: 9.5 },
                { criterionId: criteria[1]!.id, graderId: company.reviewer.id, score: 8.0 },
                { criterionId: criteria[2]!.id, graderId: company.reviewer.id, score: 8.0 },
                { criterionId: criteria[0]!.id, graderId: company.reviewer2.id, score: 6.0 },
                { criterionId: criteria[1]!.id, graderId: company.reviewer2.id, score: 8.0 },
                { criterionId: criteria[2]!.id, graderId: company.reviewer2.id, score: 5.5 },
            ],
        );

        await saveScores(company.reviewer2, app.id, {
            entries: [
                { criterionId: criteria[0]!.id, score: 6.0, comment: "Còn thiếu kiểm thử" },
                { criterionId: criteria[1]!.id, score: 8.0, comment: "Ổn" },
                { criterionId: criteria[2]!.id, score: 5.5, comment: "Chưa rõ" },
            ],
        });
        const f2 = await finishAssignment(company.reviewer2, app.id);
        expect(f2.appGraded).toBe(true);
        expect(f2.disagreements).toHaveLength(1);
        expect(f2.disagreements[0]!.criterionId).toBe(criteria[0]!.id);
        expect(f2.disagreements[0]!.diff).toBe(3.5);

        // Đơn đã chuyển GRADED + lịch sử + results
        const [finalApp] = await db.select().from(schema.applications).where(eq(schema.applications.id, app.id));
        expect(finalApp!.status).toBe("GRADED");

        const history = await db
            .select()
            .from(schema.applicationStatusHistory)
            .where(eq(schema.applicationStatusHistory.applicationId, app.id));
        expect(history.some((h) => h.fromStatus === "SUBMITTED" && h.toStatus === "GRADED")).toBe(true);

        const [res] = await db.select().from(schema.results).where(eq(schema.results.applicationId, app.id));
        expect(Number(res!.total)).toBe(expectedAgg.total);
        expect(res!.gradersCount).toBe(2);
    });

    it("làm tròn half-up chính xác tại mốc .xx5 (ví dụ 8.125 → 8.13) với hai người chấm", async () => {
        const { company, challenge, criteria } = await setupGradingChallenge({
            criteria: [
                { name: "C1", weight: 50 },
                { name: "C2", weight: 25 },
                { name: "C3", weight: 25 },
            ],
        });
        const student = await makeStudent();
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);
        await assignGraders(company.owner, challenge.id, [company.reviewer.id, company.reviewer2.id]);

        // C1: (8.5 + 8.0)/2 = 8.25 -> 8.25 * 0.50 = 4.125
        // C2: (8.0 + 8.0)/2 = 8.00 -> 8.00 * 0.25 = 2.000
        // C3: (8.0 + 8.0)/2 = 8.00 -> 8.00 * 0.25 = 2.000
        // Tổng chính xác = 8.125 -> half-up 2 chữ số = 8.13
        await saveScores(company.reviewer, app.id, {
            entries: [
                { criterionId: criteria[0]!.id, score: 8.5, comment: "" },
                { criterionId: criteria[1]!.id, score: 8.0, comment: "" },
                { criterionId: criteria[2]!.id, score: 8.0, comment: "" },
            ],
        });
        await finishAssignment(company.reviewer, app.id);

        await saveScores(company.reviewer2, app.id, {
            entries: [
                { criterionId: criteria[0]!.id, score: 8.0, comment: "" },
                { criterionId: criteria[1]!.id, score: 8.0, comment: "" },
                { criterionId: criteria[2]!.id, score: 8.0, comment: "" },
            ],
        });
        await finishAssignment(company.reviewer2, app.id);

        const [res] = await db.select().from(schema.results).where(eq(schema.results.applicationId, app.id));
        expect(Number(res!.total)).toBe(8.13);
    });
});

describe("getRanking — xếp hạng bài nộp theo tiêu chí và thời điểm nộp", () => {
    it("xếp hạng đúng: tổng điểm giảm dần → tiêu chí trọng số cao hơn → nộp sớm hơn → đồng hạng", async () => {
        const { company, challenge, criteria } = await setupGradingChallenge({
            criteria: [
                { name: "Trọng số 50", weight: 50 },
                { name: "Trọng số 30", weight: 30 },
                { name: "Trọng số 20", weight: 20 },
            ],
        });

        const t1 = new Date("2026-07-01T10:00:00.000Z");
        const t2 = new Date("2026-07-01T11:00:00.000Z");

        // Tạo 5 ứng viên với kịch bản tie-break đầy đủ:
        // A: [9, 8, 8] -> 8.50 (hạng 1)
        // B: [8, 8, 8] @ t1 -> 8.00 (bằng điểm C nhưng tiêu chí 50% cao hơn C: 8 > 7? Ta đặt:
        //    B: [8.5, 7.5, 7.5] -> 4.25 + 2.25 + 1.50 = 8.00 @ t2
        //    C: [7.0, 9.0, 9.0] -> 3.50 + 2.70 + 1.80 = 8.00 @ t1 (nộp sớm hơn B nhưng tiêu chí 50% thấp hơn → thua B!)
        //    D: [7.0, 9.0, 9.0] -> 8.00 @ t1 (giống hệt C cả điểm lẫn thời điểm → đồng hạng với C!)
        //    E: [7.0, 9.0, 9.0] -> 8.00 @ t2 (giống điểm C, D nhưng nộp trễ hơn → đứng sau C, D!)
        const specs = [
            { label: "A", scores: [9, 8, 8], submittedAt: t2 },
            { label: "B", scores: [8.5, 7.5, 7.5], submittedAt: t2 },
            { label: "C", scores: [7, 9, 9], submittedAt: t1 },
            { label: "D", scores: [7, 9, 9], submittedAt: t1 },
            { label: "E", scores: [7, 9, 9], submittedAt: t2 },
        ];

        const appsByLabel: Record<string, string> = {};
        for (const spec of specs) {
            const st = await makeStudent();
            const app = await makeApplication(challenge.id, st, "SUBMITTED");
            await db.update(schema.applications).set({ submittedAt: spec.submittedAt }).where(eq(schema.applications.id, app.id));
            await makeSubmission(app.id, 1);
            appsByLabel[spec.label] = app.id;
        }

        await assignGraders(company.owner, challenge.id, [company.reviewer.id]);
        for (const spec of specs) {
            const appId = appsByLabel[spec.label]!;
            await saveScores(company.reviewer, appId, {
                entries: spec.scores.map((score, i) => ({ criterionId: criteria[i]!.id, score, comment: "" })),
            });
            await finishAssignment(company.reviewer, appId);
        }

        const ranking = await getRanking(company.reviewer, challenge.id);
        expect(ranking).toHaveLength(5);
        expect(ranking[0]!.applicationId).toBe(appsByLabel.A);
        expect(ranking[0]!.rank).toBe(1);
        expect(ranking[1]!.applicationId).toBe(appsByLabel.B);
        expect(ranking[1]!.rank).toBe(2);

        // C và D đồng hạng 3
        const rank3Ids = new Set([ranking[2]!.applicationId, ranking[3]!.applicationId]);
        expect(rank3Ids).toEqual(new Set([appsByLabel.C, appsByLabel.D]));
        expect(ranking[2]!.rank).toBe(3);
        expect(ranking[3]!.rank).toBe(3);

        // E hạng 5 (competition ranking bỏ qua 4)
        expect(ranking[4]!.applicationId).toBe(appsByLabel.E);
        expect(ranking[4]!.rank).toBe(5);
    });

    it("property-based: getRanking luôn khớp hoàn toàn với scoring.rankSubmissions trên dữ liệu ngẫu nhiên", async () => {
        const company = await makeCompany();
        const halfStepArb = fc.integer({ min: 0, max: 20 }).map((n) => n / 2);
        const submissionArb = fc.record({
            scores: fc.tuple(halfStepArb, halfStepArb, halfStepArb),
            offsetSec: fc.integer({ min: 0, max: 3600 }),
        });

        await fc.assert(
            fc.asyncProperty(fc.array(submissionArb, { minLength: 2, maxLength: 5 }), async (rows) => {
                const { challenge, criteria } = await makeChallenge({
                    companyId: company.companyId,
                    createdBy: company.owner.id,
                    status: "GRADING",
                    slots: 10,
                    positions: 2,
                    criteria: [
                        { name: "Kỹ thuật", weight: 50 },
                        { name: "Thiết kế", weight: 30 },
                        { name: "Trình bày", weight: 20 },
                    ],
                });

                const critDefs: CriterionDef[] = criteria.map((c) => ({
                    id: c.id,
                    weight: c.weight,
                    position: c.position,
                }));

                const baseTime = new Date("2026-07-01T00:00:00.000Z").getTime();
                const expectedInputs: RankInput[] = [];

                for (const row of rows) {
                    const st = await makeStudent();
                    const app = await makeApplication(challenge.id, st, "SUBMITTED");
                    const submittedAt = new Date(baseTime + row.offsetSec * 1000);
                    await db.update(schema.applications).set({ submittedAt }).where(eq(schema.applications.id, app.id));
                    await makeSubmission(app.id, 1);

                    await assignGraders(company.owner, challenge.id, [company.reviewer.id]);
                    await saveScores(company.reviewer, app.id, {
                        entries: row.scores.map((score, i) => ({
                            criterionId: criteria[i]!.id,
                            score,
                            comment: "",
                        })),
                    });
                    await finishAssignment(company.reviewer, app.id);

                    const agg = aggregateScores(
                        critDefs,
                        row.scores.map((score, i) => ({
                            criterionId: criteria[i]!.id,
                            graderId: company.reviewer.id,
                            score,
                        })),
                    );
                    expectedInputs.push({
                        applicationId: app.id,
                        total: agg.total,
                        perCriterion: Object.fromEntries(agg.perCriterion.map((p) => [p.criterionId, p.avg])),
                        submittedAt,
                    });
                }

                const expected = rankSubmissions(expectedInputs, critDefs);
                const actual = await getRanking(company.owner, challenge.id);

                expect(actual).toHaveLength(expected.length);
                const expectedRankByApp = new Map(expected.map((e) => [e.applicationId, e.rank]));
                const expectedTotalByApp = new Map(expected.map((e) => [e.applicationId, e.total]));

                for (let i = 0; i < actual.length; i++) {
                    expect(actual[i]!.rank).toBe(expectedRankByApp.get(actual[i]!.applicationId));
                    expect(actual[i]!.total).toBe(expectedTotalByApp.get(actual[i]!.applicationId));
                    if (i > 0) {
                        expect(actual[i]!.rank).toBeGreaterThanOrEqual(actual[i - 1]!.rank);
                        expect(actual[i]!.total).toBeLessThanOrEqual(actual[i - 1]!.total);
                    }
                }
            }),
            { numRuns: 4 },
        );
    });
});
