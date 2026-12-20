import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/lib/db";
import { submissionSchema, type SubmissionInput } from "@/modules/application/dto";
import { AppError, type ErrorCode } from "@/modules/common/errors";
import { listSubmissionVersions, submitWork } from "@/modules/submission/service";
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

function validSubmissionInput(overrides: Partial<SubmissionInput> = {}): SubmissionInput {
    return {
        repoUrl: "https://github.com/ptit-student/jobconnect-solution",
        demoUrl: "https://demo.example.com/solution",
        videoUrl: null,
        notes: "Báo cáo và mã nguồn đã kiểm thử đầy đủ bằng tiếng Việt.",
        files: [],
        ...overrides,
    };
}

describe("submissionSchema — kiểm tra dữ liệu nộp bài", () => {
    it("chỉ chấp nhận liên kết https://, từ chối http:// và URL không hợp lệ", () => {
        expect(
            submissionSchema.safeParse({ repoUrl: "http://github.com/test/repo", notes: "", files: [] }).success,
        ).toBe(false);
        expect(
            submissionSchema.safeParse({ demoUrl: "http://example.com/demo", notes: "", files: [] }).success,
        ).toBe(false);
        expect(
            submissionSchema.safeParse({ videoUrl: "javascript:alert(1)", notes: "", files: [] }).success,
        ).toBe(false);
        expect(
            submissionSchema.safeParse({
                repoUrl: "https://github.com/test/repo",
                demoUrl: "https://demo.example.com",
                videoUrl: "https://youtu.be/abc123",
                notes: "Ghi chú hợp lệ",
                files: [],
            }).success,
        ).toBe(true);
    });

    it("từ chối file vượt 20MB, size <= 0 hoặc quá 10 file", () => {
        const tooBig = submissionSchema.safeParse({
            files: [{ fileKey: "k1", fileName: "a.pdf", mime: "application/pdf", size: 20 * 1024 * 1024 + 1, kind: "REPORT" }],
        });
        expect(tooBig.success).toBe(false);

        const zeroSize = submissionSchema.safeParse({
            files: [{ fileKey: "k1", fileName: "a.pdf", mime: "application/pdf", size: 0, kind: "REPORT" }],
        });
        expect(zeroSize.success).toBe(false);

        const elevenFiles = Array.from({ length: 11 }, (_, i) => ({
            fileKey: `k${i}`,
            fileName: `f${i}.pdf`,
            mime: "application/pdf",
            size: 1024,
            kind: "REPORT" as const,
        }));
        expect(submissionSchema.safeParse({ files: elevenFiles }).success).toBe(false);
    });
});

describe("submitWork — nộp bài làm của sinh viên", () => {
    it("nộp lần đầu: chuyển SHORTLISTED → SUBMITTED, tạo version 1, đặt submittedAt, ghi lịch sử, audit_logs và thông báo công ty", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const deadline = new Date("2026-07-10T17:00:00.000Z");
        const now = new Date("2026-07-08T09:30:00.000Z");
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
            submitDeadline: deadline,
        });
        const app = await makeApplication(challenge.id, student, "SHORTLISTED");

        const res = await submitWork(
            student,
            app.id,
            validSubmissionInput({
                files: [
                    {
                        fileKey: `submissions/${app.id}/report-v1.pdf`,
                        fileName: "BaoCao_v1.pdf",
                        mime: "application/pdf",
                        size: 512_000,
                        kind: "REPORT",
                    },
                ],
            }),
            { now },
        );

        expect(res).toEqual({ version: 1 });

        const [updatedApp] = await db.select().from(schema.applications).where(eq(schema.applications.id, app.id));
        expect(updatedApp!.status).toBe("SUBMITTED");
        expect(updatedApp!.submittedAt).not.toBeNull();
        expect(updatedApp!.submittedAt!.getTime()).toBe(now.getTime());

        const subs = await db.select().from(schema.submissions).where(eq(schema.submissions.applicationId, app.id));
        expect(subs).toHaveLength(1);
        expect(subs[0]!.version).toBe(1);

        const files = await db
            .select()
            .from(schema.submissionFiles)
            .where(eq(schema.submissionFiles.submissionId, subs[0]!.id));
        expect(files).toHaveLength(1);
        expect(files[0]!.fileName).toBe("BaoCao_v1.pdf");

        const history = await db
            .select()
            .from(schema.applicationStatusHistory)
            .where(eq(schema.applicationStatusHistory.applicationId, app.id));
        expect(history.some((h) => h.fromStatus === "SHORTLISTED" && h.toStatus === "SUBMITTED")).toBe(true);

        const audits = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.actorId, student.id));
        expect(audits.length).toBeGreaterThanOrEqual(1);

        const notifs = await db
            .select()
            .from(schema.notifications)
            .where(eq(schema.notifications.type, "SUBMISSION_RECEIVED"));
        const companyIds = new Set([company.owner.id, company.recruiter.id, company.reviewer.id, company.reviewer2.id]);
        expect(notifs.some((n) => companyIds.has(n.userId))).toBe(true);
    });

    it("nộp lại tạo version 2 và giữ nguyên bản cũ; bản cuối là bản được chấm và submittedAt giữ thời điểm bản đầu", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const deadline = new Date("2026-07-10T17:00:00.000Z");
        const t1 = new Date("2026-07-08T10:00:00.000Z");
        const t2 = new Date("2026-07-09T14:00:00.000Z");
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
            submitDeadline: deadline,
        });
        const app = await makeApplication(challenge.id, student, "SHORTLISTED");

        const v1 = await submitWork(student, app.id, validSubmissionInput({ notes: "Bản nộp lần 1" }), { now: t1 });
        const v2 = await submitWork(
            student,
            app.id,
            validSubmissionInput({ repoUrl: "https://github.com/ptit-student/v2", notes: "Bản nộp lần 2 cải tiến" }),
            { now: t2 },
        );

        expect(v1.version).toBe(1);
        expect(v2.version).toBe(2);

        const subs = await db
            .select()
            .from(schema.submissions)
            .where(eq(schema.submissions.applicationId, app.id))
            .orderBy(asc(schema.submissions.version));
        expect(subs).toHaveLength(2);
        expect(subs[0]!.notes).toBe("Bản nộp lần 1");
        expect(subs[1]!.notes).toBe("Bản nộp lần 2 cải tiến");

        const [updatedApp] = await db.select().from(schema.applications).where(eq(schema.applications.id, app.id));
        expect(updatedApp!.submittedAt!.getTime()).toBe(t1.getTime());

        const versions = await listSubmissionVersions(student, app.id);
        expect(versions).toHaveLength(2);
        const byVer = new Map(versions.map((v) => [v.version, v]));
        expect(byVer.get(1)!.isFinal).toBe(false);
        expect(byVer.get(2)!.isFinal).toBe(true);
    });

    it("sát hạn: now == submitDeadline vẫn nộp thành công; now == submitDeadline + 1ms bị DEADLINE_PASSED", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const deadline = new Date("2026-07-10T17:00:00.000Z");
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
            submitDeadline: deadline,
        });
        const app = await makeApplication(challenge.id, student, "SHORTLISTED");

        const ok = await submitWork(student, app.id, validSubmissionInput(), { now: deadline });
        expect(ok.version).toBe(1);

        await expectAppError(
            submitWork(student, app.id, validSubmissionInput({ notes: "Nộp trễ 1ms" }), {
                now: new Date(deadline.getTime() + 1),
            }),
            "DEADLINE_PASSED",
        );

        const subs = await db.select().from(schema.submissions).where(eq(schema.submissions.applicationId, app.id));
        expect(subs).toHaveLength(1);
    });

    it("chặn khi không có bất kỳ sản phẩm nào hoặc URL không phải https (VALIDATION)", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
        });
        const app = await makeApplication(challenge.id, student, "SHORTLISTED");

        await expectAppError(
            submitWork(student, app.id, { repoUrl: null, demoUrl: null, videoUrl: null, notes: "Chỉ ghi chú", files: [] }),
            "VALIDATION",
        );

        await expectAppError(
            submitWork(student, app.id, validSubmissionInput({ repoUrl: "http://insecure.example.com/repo" })),
            "VALIDATION",
        );
    });

    it("cho phép nộp chỉ với 1 loại sản phẩm (chỉ file báo cáo, không cần URL)", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
        });
        const app = await makeApplication(challenge.id, student, "SHORTLISTED");

        const res = await submitWork(student, app.id, {
            repoUrl: null,
            demoUrl: null,
            videoUrl: null,
            notes: "",
            files: [{ fileKey: "sub/f1.pdf", fileName: "bao-cao.pdf", mime: "application/pdf", size: 2048, kind: "REPORT" }],
        });
        expect(res.version).toBe(1);
    });

    it("chặn khi đơn không ở trạng thái SHORTLISTED hoặc SUBMITTED (INVALID_TRANSITION)", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
        });

        for (const st of ["APPLIED", "REJECTED", "WITHDRAWN", "FORFEITED", "GRADED", "SELECTED"] as const) {
            const s = await makeStudent();
            const app = await makeApplication(challenge.id, s, st);
            await expectAppError(submitWork(s, app.id, validSubmissionInput()), "INVALID_TRANSITION");
        }
    });

    it("chặn khi bài toán không ở trạng thái IN_PROGRESS (INVALID_TRANSITION)", async () => {
        const company = await makeCompany();
        for (const st of ["OPEN", "SCREENING", "GRADING", "CLOSED"] as const) {
            const { challenge } = await makeChallenge({
                companyId: company.companyId,
                createdBy: company.owner.id,
                status: st,
            });
            const s = await makeStudent();
            const app = await makeApplication(challenge.id, s, "SHORTLISTED");
            await expectAppError(submitWork(s, app.id, validSubmissionInput()), "INVALID_TRANSITION");
        }
    });

    it("chỉ chủ đơn được nộp: sinh viên khác bị NOT_FOUND, công ty hoặc nhà trường bị FORBIDDEN", async () => {
        const company = await makeCompany();
        const schoolStaff = await makeSchoolStaff();
        const ownerStudent = await makeStudent();
        const otherStudent = await makeStudent();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
        });
        const app = await makeApplication(challenge.id, ownerStudent, "SHORTLISTED");

        await expectAppError(submitWork(otherStudent, app.id, validSubmissionInput()), "NOT_FOUND");
        await expectAppError(submitWork(company.owner, app.id, validSubmissionInput()), "FORBIDDEN");
        await expectAppError(submitWork(schoolStaff, app.id, validSubmissionInput()), "FORBIDDEN");
    });

    it("hai lần nộp đồng thời không bao giờ trùng version và lưu đủ cả hai phiên bản", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const now = new Date("2026-07-08T12:00:00.000Z");
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
            submitDeadline: new Date("2026-07-10T17:00:00.000Z"),
        });
        const app = await makeApplication(challenge.id, student, "SHORTLISTED");

        const [r1, r2] = await Promise.all([
            submitWork(student, app.id, validSubmissionInput({ notes: "Nộp song song A" }), { now }),
            submitWork(student, app.id, validSubmissionInput({ notes: "Nộp song song B" }), { now }),
        ]);

        const versions = [r1.version, r2.version].sort((a, b) => a - b);
        expect(versions).toEqual([1, 2]);

        const rows = await db
            .select()
            .from(schema.submissions)
            .where(eq(schema.submissions.applicationId, app.id))
            .orderBy(asc(schema.submissions.version));
        expect(rows.map((r) => r.version)).toEqual([1, 2]);
    });
});

describe("listSubmissionVersions — quyền xem danh sách phiên bản bài nộp", () => {
    it("công ty bị FORBIDDEN khi bài toán chưa sang GRADING/CLOSED; xem được khi GRADING và CLOSED", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
        });
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);
        await makeSubmission(app.id, 2);

        // Sinh viên chủ đơn xem được ngay khi IN_PROGRESS
        const studentView = await listSubmissionVersions(student, app.id);
        expect(studentView).toHaveLength(2);
        expect(studentView.find((v) => v.version === 2)!.isFinal).toBe(true);
        expect(studentView.find((v) => v.version === 1)!.isFinal).toBe(false);

        // Công ty chưa được xem khi IN_PROGRESS
        await expectAppError(listSubmissionVersions(company.owner, app.id), "FORBIDDEN");
        await expectAppError(listSubmissionVersions(company.reviewer, app.id), "FORBIDDEN");

        // Chuyển sang GRADING → công ty xem được
        await db.update(schema.challenges).set({ status: "GRADING" }).where(eq(schema.challenges.id, challenge.id));
        const gradingView = await listSubmissionVersions(company.reviewer, app.id);
        expect(gradingView).toHaveLength(2);
        expect(gradingView.find((v) => v.version === 2)!.isFinal).toBe(true);

        // Chuyển sang CLOSED → công ty vẫn xem được
        await db.update(schema.challenges).set({ status: "CLOSED" }).where(eq(schema.challenges.id, challenge.id));
        const closedView = await listSubmissionVersions(company.owner, app.id);
        expect(closedView).toHaveLength(2);
    });

    it("người ngoài (sinh viên khác, công ty khác) bị NOT_FOUND (chống IDOR)", async () => {
        const company1 = await makeCompany();
        const company2 = await makeCompany();
        const ownerStudent = await makeStudent();
        const otherStudent = await makeStudent();
        const { challenge } = await makeChallenge({
            companyId: company1.companyId,
            createdBy: company1.owner.id,
            status: "GRADING",
        });
        const app = await makeApplication(challenge.id, ownerStudent, "SUBMITTED");
        await makeSubmission(app.id, 1);

        await expectAppError(listSubmissionVersions(otherStudent, app.id), "NOT_FOUND");
        await expectAppError(listSubmissionVersions(company2.owner, app.id), "NOT_FOUND");
    });
});
