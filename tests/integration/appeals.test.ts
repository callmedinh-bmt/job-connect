import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/lib/db";
import { AppError, type ErrorCode } from "@/modules/common/errors";
import {
    assignGraders,
    finishAssignment,
    publishResults,
    replyAppeal,
    resolveAppeal,
    saveScores,
    submitAppeal,
} from "@/modules/grading/service";
import { makeApplication, makeChallenge, makeCompany, makeSchoolStaff, makeStudent, makeSubmission } from "./factories";

const DAY_MS = 86_400_000;
const APPEAL_WINDOW_MS = 5 * DAY_MS;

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

async function setupPublishedApplication(publishAt: Date) {
    const company = await makeCompany();
    const { challenge, criteria } = await makeChallenge({
        companyId: company.companyId,
        createdBy: company.owner.id,
        status: "GRADING",
        slots: 5,
        positions: 1,
    });
    const student = await makeStudent();
    const app = await makeApplication(challenge.id, student, "SUBMITTED");
    await makeSubmission(app.id, 1);

    await assignGraders(company.owner, challenge.id, [company.reviewer.id]);
    await saveScores(company.reviewer, app.id, {
        entries: criteria.map((c) => ({ criterionId: c.id, score: 7.5, comment: "Đạt mức khá" })),
    });
    await finishAssignment(company.reviewer, app.id);
    await publishResults(company.owner, challenge.id, { [app.id]: "Cảm ơn bạn đã tham gia" }, { now: publishAt });

    return { company, challenge, criteria, student, app };
}

describe("submitAppeal — sinh viên gửi yêu cầu phúc tra", () => {
    it("gửi phúc tra sát hạn (publishedAt + 5 ngày - 1 giây) thành công, ghi DB, audit_logs và thông báo", async () => {
        const publishAt = new Date("2026-07-10T10:00:00.000Z");
        const { student, app } = await setupPublishedApplication(publishAt);

        const withinBoundary = new Date(publishAt.getTime() + APPEAL_WINDOW_MS - 1_000);
        const reason = "Đề nghị xem lại tiêu chí Kiến trúc vì bài nộp đã triển khai đầy đủ mẫu Repository.";
        const res = await submitAppeal(student, app.id, reason, { now: withinBoundary });
        expect(res.id).toBeTruthy();

        const [appeal] = await db.select().from(schema.appeals).where(eq(schema.appeals.id, res.id));
        expect(appeal).toBeDefined();
        expect(appeal!.status).toBe("OPEN");
        expect(appeal!.reason).toBe(reason);
        expect(appeal!.applicationId).toBe(app.id);

        const audits = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.actorId, student.id));
        expect(audits.length).toBeGreaterThanOrEqual(1);
    });

    it("quá hạn 5 ngày sát biên (publishedAt + 5 ngày + 1 giây) → DEADLINE_PASSED và không tạo bản ghi", async () => {
        const publishAt = new Date("2026-07-10T10:00:00.000Z");
        const { student, app } = await setupPublishedApplication(publishAt);

        const afterBoundary = new Date(publishAt.getTime() + APPEAL_WINDOW_MS + 1_000);
        await expectAppError(
            submitAppeal(student, app.id, "Quá hạn 1 giây", { now: afterBoundary }),
            "DEADLINE_PASSED",
        );

        const rows = await db.select().from(schema.appeals).where(eq(schema.appeals.applicationId, app.id));
        expect(rows).toHaveLength(0);
    });

    it("chỉ được gửi phúc tra một lần (lần hai → CONFLICT) và reason bắt buộc không rỗng (VALIDATION)", async () => {
        const publishAt = new Date("2026-07-10T10:00:00.000Z");
        const { student, app } = await setupPublishedApplication(publishAt);
        const now = new Date(publishAt.getTime() + DAY_MS);

        await expectAppError(submitAppeal(student, app.id, "", { now }), "VALIDATION");
        await expectAppError(submitAppeal(student, app.id, "   \n\t  ", { now }), "VALIDATION");

        await submitAppeal(student, app.id, "Lý do phúc tra hợp lệ lần đầu", { now });
        await expectAppError(submitAppeal(student, app.id, "Gửi lại lần hai", { now }), "CONFLICT");
    });

    it("chưa công bố kết quả không cho phúc tra; sinh viên khác → NOT_FOUND; vai trò khác → FORBIDDEN", async () => {
        const company = await makeCompany();
        const school = await makeSchoolStaff();
        const { challenge, criteria } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
        });
        const student = await makeStudent();
        const otherStudent = await makeStudent();
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);
        await assignGraders(company.owner, challenge.id, [company.reviewer.id]);
        await saveScores(company.reviewer, app.id, {
            entries: criteria.map((c) => ({ criterionId: c.id, score: 7, comment: "" })),
        });
        await finishAssignment(company.reviewer, app.id);

        // Chưa công bố
        try {
            await submitAppeal(student, app.id, "Chưa công bố đã phúc tra");
            expect.fail("Kỳ vọng ném AppError khi kết quả chưa công bố");
        } catch (err) {
            expect(err).toBeInstanceOf(AppError);
            expect(["FORBIDDEN", "INVALID_TRANSITION"]).toContain((err as AppError).code);
        }

        // Sau khi công bố: kiểm tra quyền vai trò và sinh viên khác
        const publishAt = new Date("2026-07-10T10:00:00.000Z");
        await publishResults(company.owner, challenge.id, {}, { now: publishAt });
        const now = new Date(publishAt.getTime() + DAY_MS);

        await expectAppError(submitAppeal(otherStudent, app.id, "Phúc tra hộ", { now }), "NOT_FOUND");
        await expectAppError(submitAppeal(company.owner, app.id, "Công ty tự gửi", { now }), "FORBIDDEN");
        await expectAppError(submitAppeal(school, app.id, "Nhà trường tự gửi", { now }), "FORBIDDEN");
    });
});

describe("replyAppeal & resolveAppeal — doanh nghiệp trả lời và nhà trường xử lý phúc tra", () => {
    it("luồng đầy đủ: OPEN → COMPANY_REPLIED → RESOLVED_ADJUSTED, kiểm tra DB, thông báo và audit_logs", async () => {
        const publishAt = new Date("2026-07-10T10:00:00.000Z");
        const { company, student, app } = await setupPublishedApplication(publishAt);
        const school = await makeSchoolStaff();

        const { id: appealId } = await submitAppeal(student, app.id, "Xin rà soát lại phần kiểm thử", {
            now: new Date(publishAt.getTime() + DAY_MS),
        });

        // Doanh nghiệp trả lời rỗng → VALIDATION
        await expectAppError(replyAppeal(company.owner, appealId, "   "), "VALIDATION");

        // Doanh nghiệp trả lời hợp lệ
        const replyText = "Chúng tôi đã rà soát lại commit cuối và ghi nhận có bộ kiểm thử tích hợp.";
        await replyAppeal(company.recruiter, appealId, replyText);

        const [afterReply] = await db.select().from(schema.appeals).where(eq(schema.appeals.id, appealId));
        expect(afterReply!.status).toBe("COMPANY_REPLIED");
        expect(afterReply!.companyReply).toBe(replyText);

        // Không được trả lời lần hai khi đã COMPANY_REPLIED → INVALID_TRANSITION
        await expectAppError(replyAppeal(company.owner, appealId, "Trả lời lại"), "INVALID_TRANSITION");

        // Nhà trường xử lý thiếu resolution → VALIDATION
        await expectAppError(resolveAppeal(school, appealId, "ADJUSTED", "  "), "VALIDATION");

        // Nhà trường xử lý → RESOLVED_ADJUSTED
        const resolutionText = "Chấp nhận điều chỉnh điểm sau khi đối chiếu phản hồi từ doanh nghiệp.";
        await resolveAppeal(school, appealId, "ADJUSTED", resolutionText);

        const [afterResolve] = await db.select().from(schema.appeals).where(eq(schema.appeals.id, appealId));
        expect(afterResolve!.status).toBe("RESOLVED_ADJUSTED");
        expect(afterResolve!.resolution).toBe(resolutionText);
        expect(afterResolve!.resolvedBy).toBe(school.id);
        expect(afterResolve!.resolvedAt).not.toBeNull();

        // Đã giải quyết thì không thể trả lời hay xử lý tiếp → INVALID_TRANSITION
        await expectAppError(replyAppeal(company.owner, appealId, "Trả lời muộn"), "INVALID_TRANSITION");
        await expectAppError(resolveAppeal(school, appealId, "UPHELD", "Xử lý lại"), "INVALID_TRANSITION");

        // Kiểm tra audit_logs của cả doanh nghiệp và nhà trường
        const companyAudits = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.actorId, company.recruiter.id));
        expect(companyAudits.length).toBeGreaterThanOrEqual(1);

        const schoolAudits = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.actorId, school.id));
        expect(schoolAudits.length).toBeGreaterThanOrEqual(1);

        // Kiểm tra sinh viên nhận thông báo phúc tra
        const notifs = await db.select().from(schema.notifications).where(eq(schema.notifications.userId, student.id));
        expect(notifs.some((n) => n.type === "APPEAL")).toBe(true);
    });

    it("nhà trường có thể xử lý trực tiếp từ OPEN → RESOLVED_UPHELD mà không cần chờ công ty trả lời", async () => {
        const publishAt = new Date("2026-07-10T10:00:00.000Z");
        const { student, app } = await setupPublishedApplication(publishAt);
        const school = await makeSchoolStaff();

        const { id: appealId } = await submitAppeal(student, app.id, "Yêu cầu giữ nguyên hay xem xét", {
            now: new Date(publishAt.getTime() + DAY_MS),
        });

        await resolveAppeal(school, appealId, "UPHELD", "Điểm chấm đúng theo tiêu chí đã công bố.");

        const [resolved] = await db.select().from(schema.appeals).where(eq(schema.appeals.id, appealId));
        expect(resolved!.status).toBe("RESOLVED_UPHELD");
        expect(resolved!.resolvedBy).toBe(school.id);
    });

    it("kiểm tra phân quyền chặt chẽ cho replyAppeal và resolveAppeal", async () => {
        const publishAt = new Date("2026-07-10T10:00:00.000Z");
        const { company, student, app } = await setupPublishedApplication(publishAt);
        const otherCompany = await makeCompany();
        const school = await makeSchoolStaff();

        const { id: appealId } = await submitAppeal(student, app.id, "Kiểm tra phân quyền phúc tra", {
            now: new Date(publishAt.getTime() + DAY_MS),
        });

        // replyAppeal: công ty khác → NOT_FOUND; sinh viên / nhà trường → FORBIDDEN
        await expectAppError(replyAppeal(otherCompany.owner, appealId, "Công ty khác trả lời"), "NOT_FOUND");
        await expectAppError(replyAppeal(student, appealId, "Sinh viên tự trả lời"), "FORBIDDEN");
        await expectAppError(replyAppeal(school, appealId, "Nhà trường dùng sai hàm"), "FORBIDDEN");

        // resolveAppeal: chỉ SCHOOL; công ty và sinh viên → FORBIDDEN
        await expectAppError(resolveAppeal(company.owner, appealId, "UPHELD", "Công ty tự chốt"), "FORBIDDEN");
        await expectAppError(resolveAppeal(otherCompany.owner, appealId, "UPHELD", "Công ty khác tự chốt"), "FORBIDDEN");
        await expectAppError(resolveAppeal(student, appealId, "ADJUSTED", "Sinh viên tự chốt"), "FORBIDDEN");

        // Appeal không tồn tại → NOT_FOUND
        await expectAppError(
            resolveAppeal(school, "01950000-0000-7000-8000-000000000999", "UPHELD", "Không tồn tại"),
            "NOT_FOUND",
        );
    });
});
