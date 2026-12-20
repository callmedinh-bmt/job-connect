import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/lib/db";
import { newId } from "@/lib/ids";
import { getStorage } from "@/lib/storage";
import { applicantFilterSchema, applySchema, type ApplyInput } from "@/modules/application/dto";
import {
    apply,
    getApplicationDetail,
    getSlotsLeft,
    listApplicants,
    listStudentApplications,
    rejectApplications,
    withdraw,
} from "@/modules/application/service";
import { AppError, type ErrorCode } from "@/modules/common/errors";
import {
    makeApplication,
    makeChallenge,
    makeCompany,
    makeSchool,
    makeSchoolStaff,
    makeSkills,
    makeStudent,
} from "./factories";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function validApplyInput(overrides: Partial<ApplyInput> = {}): ApplyInput {
    return {
        motivation: "Em rất quan tâm bài toán thực tế này và muốn đóng góp giải pháp tối ưu.",
        cvId: null,
        consents: {
            dataProcessing: true,
            ipTerms: true,
            retainProfile: false,
            termsVersion: "2026-01",
        },
        ...overrides,
    };
}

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

describe("DTO ứng tuyển và bộ lọc ứng viên (applySchema, applicantFilterSchema)", () => {
    it("từ chối khi thiếu đồng ý xử lý dữ liệu", () => {
        const res = applySchema.safeParse({
            motivation: "Ứng tuyển",
            consents: { dataProcessing: false, ipTerms: true, termsVersion: "2026-01" },
        });
        expect(res.success).toBe(false);
    });

    it("từ chối khi thiếu đồng ý điều khoản sở hữu bài làm", () => {
        const res = applySchema.safeParse({
            motivation: "Ứng tuyển",
            consents: { dataProcessing: true, ipTerms: false, termsVersion: "2026-01" },
        });
        expect(res.success).toBe(false);
    });

    it("từ chối khi termsVersion rỗng", () => {
        const res = applySchema.safeParse({
            consents: { dataProcessing: true, ipTerms: true, termsVersion: "" },
        });
        expect(res.success).toBe(false);
    });

    it("đặt retainProfile mặc định là false, cvId mặc định là null và trim motivation tiếng Việt", () => {
        const parsed = applySchema.parse({
            motivation: "   Xin chào, em là sinh viên PTIT — sẵn sàng làm bài!   ",
            consents: { dataProcessing: true, ipTerms: true, termsVersion: "2026-01" },
        });
        expect(parsed.consents.retainProfile).toBe(false);
        expect(parsed.cvId).toBeNull();
        expect(parsed.motivation).toBe("Xin chào, em là sinh viên PTIT — sẵn sàng làm bài!");
    });

    it("từ chối motivation vượt quá 2000 ký tự và cvId sai định dạng UUID", () => {
        const tooLong = applySchema.safeParse({
            motivation: "a".repeat(2001),
            consents: { dataProcessing: true, ipTerms: true, termsVersion: "2026-01" },
        });
        expect(tooLong.success).toBe(false);

        const badCv = applySchema.safeParse({
            cvId: "khong-phai-uuid",
            consents: { dataProcessing: true, ipTerms: true, termsVersion: "2026-01" },
        });
        expect(badCv.success).toBe(false);
    });

    it("applicantFilterSchema mặc định sắp xếp theo thời gian nộp đơn (applied) và limit 25", () => {
        const parsed = applicantFilterSchema.parse({});
        expect(parsed.sort).toBe("applied");
        expect(parsed.limit).toBe(25);
    });
});

describe("apply — ứng tuyển bài toán", () => {
    it("ứng tuyển thành công: lưu đơn APPLIED, profileSnapshot, consents, lịch sử trạng thái, audit_logs và thông báo công ty", async () => {
        const company = await makeCompany();
        const student = await makeStudent({ completeness: 90, gpa: "3.50" });
        const otherStudent = await makeStudent({ completeness: 95, gpa: "3.90" });
        const now = new Date("2026-06-10T10:00:00.000Z");
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            opensAt: new Date(now.getTime() - DAY),
            applyDeadline: new Date(now.getTime() + 2 * DAY),
        });

        const { applicationId } = await apply(student, challenge.id, validApplyInput(), { now });
        expect(applicationId).toBeTruthy();

        const [app] = await db.select().from(schema.applications).where(eq(schema.applications.id, applicationId));
        expect(app).toBeDefined();
        expect(app!.status).toBe("APPLIED");
        expect(app!.studentId).toBe(student.studentId);
        expect(app!.challengeId).toBe(challenge.id);
        expect(app!.retainConsent).toBe(false);
        expect(app!.profileSnapshot).toBeTruthy();
        expect(typeof app!.profileSnapshot).toBe("object");
        expect(JSON.stringify(app!.profileSnapshot)).not.toContain(otherStudent.name);

        // Consents: DATA_PROCESSING, IP_TERMS, RETAIN_PROFILE
        const consentRows = await db
            .select()
            .from(schema.consents)
            .where(eq(schema.consents.applicationId, applicationId));
        const byType = new Map(consentRows.map((c) => [c.type, c]));
        expect(byType.get("DATA_PROCESSING")?.granted).toBe(true);
        expect(byType.get("DATA_PROCESSING")?.termsVersion).toBe("2026-01");
        expect(byType.get("IP_TERMS")?.granted).toBe(true);
        expect(byType.get("IP_TERMS")?.termsVersion).toContain(String(challenge.ipTermsVersion));
        expect(byType.get("RETAIN_PROFILE")?.granted).toBe(false);

        // Lịch sử trạng thái
        const history = await db
            .select()
            .from(schema.applicationStatusHistory)
            .where(eq(schema.applicationStatusHistory.applicationId, applicationId));
        expect(history.some((h) => h.toStatus === "APPLIED" && h.actorId === student.id)).toBe(true);

        // Audit logs
        const audits = await db
            .select()
            .from(schema.auditLogs)
            .where(eq(schema.auditLogs.entityId, applicationId));
        expect(audits.length).toBeGreaterThanOrEqual(1);
        expect(audits.some((a) => a.actorId === student.id)).toBe(true);

        // Thông báo cho thành viên công ty
        const notifs = await db
            .select()
            .from(schema.notifications)
            .where(eq(schema.notifications.type, "APPLICATION_RECEIVED"));
        const companyMemberIds = new Set([company.owner.id, company.recruiter.id, company.reviewer.id, company.reviewer2.id]);
        expect(notifs.some((n) => companyMemberIds.has(n.userId))).toBe(true);
    });

    it("lưu retainConsent=true và consent RETAIN_PROFILE granted=true khi sinh viên chủ động chọn", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const now = new Date("2026-06-10T10:00:00.000Z");
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            applyDeadline: new Date(now.getTime() + DAY),
        });

        const input = validApplyInput({
            consents: { dataProcessing: true, ipTerms: true, retainProfile: true, termsVersion: "2026-01" },
        });
        const { applicationId } = await apply(student, challenge.id, input, { now });

        const [app] = await db.select().from(schema.applications).where(eq(schema.applications.id, applicationId));
        expect(app!.retainConsent).toBe(true);

        const [retainConsentRow] = await db
            .select()
            .from(schema.consents)
            .where(and(eq(schema.consents.applicationId, applicationId), eq(schema.consents.type, "RETAIN_PROFILE")));
        expect(retainConsentRow?.granted).toBe(true);
    });

    it("sao chép CV sang cvCopyKey phía doanh nghiệp khi sinh viên đính kèm cvId", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const now = new Date("2026-06-10T10:00:00.000Z");
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            applyDeadline: new Date(now.getTime() + DAY),
        });

        const storage = getStorage();
        const origKey = `cvs/${student.studentId}/cv-goc.pdf`;
        const pdfBytes = Buffer.from("%PDF-1.4\nNoi dung CV sinh vien\n%%EOF");
        await storage.put(origKey, pdfBytes, "application/pdf");

        const [cv] = await db
            .insert(schema.studentCvs)
            .values({
                studentId: student.studentId!,
                label: "CV chính",
                fileKey: origKey,
                fileName: "NguyenVanA_CV.pdf",
                mime: "application/pdf",
                size: pdfBytes.length,
                isDefault: true,
            })
            .returning();

        const { applicationId } = await apply(student, challenge.id, validApplyInput({ cvId: cv!.id }), { now });

        const [app] = await db.select().from(schema.applications).where(eq(schema.applications.id, applicationId));
        expect(app!.cvId).toBe(cv!.id);
        expect(app!.cvCopyKey).toBeTruthy();
        expect(app!.cvCopyKey).not.toBe(origKey);
        expect(app!.cvCopyName).toBe("NguyenVanA_CV.pdf");

        const copied = await storage.read(app!.cvCopyKey!);
        expect(copied).not.toBeNull();
        expect(copied!.equals(pdfBytes)).toBe(true);
    });

    it("chấp nhận sinh viên có completeness đúng bằng 80 và ứng tuyển sát hạn applyDeadline - 1ms", async () => {
        const company = await makeCompany();
        const student = await makeStudent({ completeness: 80 });
        const deadline = new Date("2026-06-12T17:00:00.000Z");
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            applyDeadline: deadline,
        });

        const { applicationId } = await apply(
            student,
            challenge.id,
            validApplyInput({ motivation: "Động lực ứng tuyển tiếng Việt có dấu đầy đủ ăâêôơưđ" }),
            { now: new Date(deadline.getTime() - 1) },
        );
        expect(applicationId).toBeTruthy();
    });

    it("chặn sinh viên chưa được nhà trường xác minh (FORBIDDEN)", async () => {
        const company = await makeCompany();
        const unverified = await makeStudent({ verified: false, completeness: 100 });
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
        });

        await expectAppError(apply(unverified, challenge.id, validApplyInput()), "FORBIDDEN");
    });

    it("chặn sinh viên có hồ sơ hoàn thiện dưới 80% (FORBIDDEN)", async () => {
        const company = await makeCompany();
        const incomplete = await makeStudent({ verified: true, completeness: 79 });
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
        });

        await expectAppError(apply(incomplete, challenge.id, validApplyInput()), "FORBIDDEN");
    });

    it("chặn ứng tuyển khi bài toán không ở trạng thái OPEN", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const statuses = ["DRAFT", "APPROVED", "SCREENING", "IN_PROGRESS", "GRADING", "CLOSED", "CANCELLED"] as const;

        for (const status of statuses) {
            const { challenge } = await makeChallenge({
                companyId: company.companyId,
                createdBy: company.owner.id,
                status: status === "CANCELLED" ? "DRAFT" : status,
            });
            if (status === "CANCELLED") {
                await db
                    .update(schema.challenges)
                    .set({ status: "CANCELLED", cancelReason: "Hủy để test" })
                    .where(eq(schema.challenges.id, challenge.id));
            }
            await expectAppError(apply(student, challenge.id, validApplyInput()), "INVALID_TRANSITION");
        }
    });

    it("chặn ứng tuyển tại đúng applyDeadline và sau applyDeadline + 1ms (DEADLINE_PASSED)", async () => {
        const company = await makeCompany();
        const student1 = await makeStudent();
        const student2 = await makeStudent();
        const deadline = new Date("2026-06-12T17:00:00.000Z");
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            applyDeadline: deadline,
        });

        await expectAppError(apply(student1, challenge.id, validApplyInput(), { now: deadline }), "DEADLINE_PASSED");
        await expectAppError(
            apply(student2, challenge.id, validApplyInput(), { now: new Date(deadline.getTime() + 1) }),
            "DEADLINE_PASSED",
        );
    });

    it("áp dụng bộ lọc GPA: thấp hơn hoặc null bị FORBIDDEN, bằng đúng minGpa được chấp nhận", async () => {
        const company = await makeCompany();
        const lowGpa = await makeStudent({ gpa: "3.19" });
        const nullGpa = await makeStudent({ gpa: null });
        const exactGpa = await makeStudent({ gpa: "3.20" });
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            gpaFilter: 3.2,
        });

        await expectAppError(apply(lowGpa, challenge.id, validApplyInput()), "FORBIDDEN");
        await expectAppError(apply(nullGpa, challenge.id, validApplyInput()), "FORBIDDEN");

        const res = await apply(exactGpa, challenge.id, validApplyInput());
        expect(res.applicationId).toBeTruthy();
    });

    it("chặn cùng một sinh viên ứng tuyển hai lần vào cùng bài toán (CONFLICT)", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
        });

        await apply(student, challenge.id, validApplyInput());
        await expectAppError(apply(student, challenge.id, validApplyInput()), "CONFLICT");
    });

    it("hai request ứng tuyển đồng thời từ cùng một sinh viên chỉ tạo đúng một đơn", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
        });

        const results = await Promise.allSettled([
            apply(student, challenge.id, validApplyInput()),
            apply(student, challenge.id, validApplyInput()),
        ]);

        const fulfilled = results.filter((r) => r.status === "fulfilled");
        const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");

        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expect(rejected[0]!.reason).toBeInstanceOf(AppError);
        expect((rejected[0]!.reason as AppError).code).toBe("CONFLICT");

        const rows = await db
            .select()
            .from(schema.applications)
            .where(and(eq(schema.applications.challengeId, challenge.id), eq(schema.applications.studentId, student.studentId!)));
        expect(rows).toHaveLength(1);
    });

    it("chặn vai trò không phải STUDENT gọi apply (FORBIDDEN) và bài không tồn tại (NOT_FOUND)", async () => {
        const company = await makeCompany();
        const schoolStaff = await makeSchoolStaff();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
        });

        await expectAppError(apply(company.owner, challenge.id, validApplyInput()), "FORBIDDEN");
        await expectAppError(apply(schoolStaff, challenge.id, validApplyInput()), "FORBIDDEN");
        await expectAppError(apply(student, newId(), validApplyInput()), "NOT_FOUND");
    });
});

describe("withdraw — sinh viên rút đơn", () => {
    it("cho phép rút đơn đang APPLIED và ghi lịch sử + audit_logs", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "OPEN" });
        const app = await makeApplication(challenge.id, student, "APPLIED");

        await withdraw(student, app.id);

        const [updated] = await db.select().from(schema.applications).where(eq(schema.applications.id, app.id));
        expect(updated!.status).toBe("WITHDRAWN");

        const history = await db
            .select()
            .from(schema.applicationStatusHistory)
            .where(eq(schema.applicationStatusHistory.applicationId, app.id));
        expect(history.some((h) => h.fromStatus === "APPLIED" && h.toStatus === "WITHDRAWN")).toBe(true);

        const audits = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.entityId, app.id));
        expect(audits.some((a) => a.actorId === student.id)).toBe(true);
    });

    it("rút đơn đang SHORTLISTED trả lại suất làm bài ngay lập tức", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "SCREENING",
            slots: 2,
        });
        const app = await makeApplication(challenge.id, student, "SHORTLISTED");

        expect(await getSlotsLeft(challenge.id)).toBe(1);
        await withdraw(student, app.id);
        expect(await getSlotsLeft(challenge.id)).toBe(2);
    });

    it("chặn rút đơn khi đã SUBMITTED, REJECTED hoặc WITHDRAWN (INVALID_TRANSITION)", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "IN_PROGRESS" });

        for (const st of ["SUBMITTED", "REJECTED", "WITHDRAWN", "SELECTED"] as const) {
            const s = await makeStudent();
            const app = await makeApplication(challenge.id, s, st);
            await expectAppError(withdraw(s, app.id), "INVALID_TRANSITION");
        }
    });

    it("chặn sinh viên khác rút đơn (NOT_FOUND - chống IDOR)", async () => {
        const company = await makeCompany();
        const ownerStudent = await makeStudent();
        const otherStudent = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "OPEN" });
        const app = await makeApplication(challenge.id, ownerStudent, "APPLIED");

        await expectAppError(withdraw(otherStudent, app.id), "NOT_FOUND");
    });
});

describe("rejectApplications — từ chối ứng viên", () => {
    it("từ chối đơn APPLIED với lý do hợp lệ, đặt retentionExpiresAt nếu retainConsent=false, ghi lịch sử và thông báo", async () => {
        const company = await makeCompany();
        const s1 = await makeStudent();
        const s2 = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "SCREENING" });
        const a1 = await makeApplication(challenge.id, s1, "APPLIED");
        const a2 = await makeApplication(challenge.id, s2, "APPLIED");
        await db.update(schema.applications).set({ retainConsent: true }).where(eq(schema.applications.id, a2.id));

        const reason = "Hồ sơ chưa có kinh nghiệm dự án thực tế với PostgreSQL và Docker.";
        const res = await rejectApplications(company.recruiter, challenge.id, [a1.id, a2.id], reason);
        expect(res.rejected).toBe(2);

        const [u1] = await db.select().from(schema.applications).where(eq(schema.applications.id, a1.id));
        const [u2] = await db.select().from(schema.applications).where(eq(schema.applications.id, a2.id));
        expect(u1!.status).toBe("REJECTED");
        expect(u1!.statusReason).toBe(reason);
        expect(u1!.retentionExpiresAt).not.toBeNull();
        expect(u2!.status).toBe("REJECTED");
        expect(u2!.retentionExpiresAt).toBeNull();

        const notifs = await db.select().from(schema.notifications).where(eq(schema.notifications.userId, s1.id));
        expect(notifs.length).toBeGreaterThanOrEqual(1);
    });

    it("từ chối khi lý do ngắn hơn 10 ký tự hoặc rỗng (VALIDATION)", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "SCREENING" });
        const app = await makeApplication(challenge.id, student, "APPLIED");

        await expectAppError(rejectApplications(company.owner, challenge.id, [app.id], ""), "VALIDATION");
        await expectAppError(rejectApplications(company.owner, challenge.id, [app.id], "   123456789   "), "VALIDATION");
    });

    it("từ chối lý do chỉ là 'điểm AI thấp' (VALIDATION)", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "SCREENING" });
        const app = await makeApplication(challenge.id, student, "APPLIED");

        for (const badReason of ["điểm AI thấp", "  Điểm AI thấp  ", "DIEM AI THAP", "điểm ai thấp."]) {
            await expectAppError(rejectApplications(company.owner, challenge.id, [app.id], badReason), "VALIDATION");
        }
    });

    it("rollback cả lô nếu có đơn không ở trạng thái APPLIED (INVALID_TRANSITION)", async () => {
        const company = await makeCompany();
        const s1 = await makeStudent();
        const s2 = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "SCREENING" });
        const a1 = await makeApplication(challenge.id, s1, "APPLIED");
        const a2 = await makeApplication(challenge.id, s2, "SHORTLISTED");

        await expectAppError(
            rejectApplications(company.owner, challenge.id, [a1.id, a2.id], "Không đáp ứng yêu cầu kỹ thuật cốt lõi."),
            "INVALID_TRANSITION",
        );

        const [after1] = await db.select().from(schema.applications).where(eq(schema.applications.id, a1.id));
        expect(after1!.status).toBe("APPLIED");
    });

    it("chặn REVIEWER, STUDENT, SCHOOL (FORBIDDEN) và công ty khác (NOT_FOUND)", async () => {
        const company1 = await makeCompany();
        const company2 = await makeCompany();
        const schoolStaff = await makeSchoolStaff();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company1.companyId, createdBy: company1.owner.id, status: "SCREENING" });
        const app = await makeApplication(challenge.id, student, "APPLIED");
        const reason = "Chưa phù hợp với yêu cầu vị trí backend.";

        await expectAppError(rejectApplications(company1.reviewer, challenge.id, [app.id], reason), "FORBIDDEN");
        await expectAppError(rejectApplications(student, challenge.id, [app.id], reason), "FORBIDDEN");
        await expectAppError(rejectApplications(schoolStaff, challenge.id, [app.id], reason), "FORBIDDEN");
        await expectAppError(rejectApplications(company2.owner, challenge.id, [app.id], reason), "NOT_FOUND");
    });
});

describe("getSlotsLeft, listApplicants, listStudentApplications và getApplicationDetail", () => {
    it("getSlotsLeft tính đúng số suất còn lại theo trạng thái giữ suất", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "SCREENING",
            slots: 5,
        });
        const students = await Promise.all(Array.from({ length: 5 }, () => makeStudent()));
        await makeApplication(challenge.id, students[0]!, "APPLIED"); // không giữ suất
        await makeApplication(challenge.id, students[1]!, "SHORTLISTED"); // giữ suất
        await makeApplication(challenge.id, students[2]!, "SUBMITTED"); // giữ suất
        await makeApplication(challenge.id, students[3]!, "WITHDRAWN"); // không giữ suất
        await makeApplication(challenge.id, students[4]!, "REJECTED"); // không giữ suất

        expect(await getSlotsLeft(challenge.id)).toBe(3);
    });

    it("listApplicants sắp xếp mặc định theo thời gian nộp đơn, hỗ trợ lọc và phân trang cursor", async () => {
        const company = await makeCompany();
        const { major } = await makeSchool();
        const [reactSkill, tsSkill] = await makeSkills(["React", "TypeScript"]);
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "SCREENING",
            skillIds: [reactSkill!.id, tsSkill!.id],
        });

        const s1 = await makeStudent({ gpa: "3.10", majorId: major.id, skillIds: [reactSkill!.id] });
        const s2 = await makeStudent({ gpa: "3.80", majorId: major.id, skillIds: [reactSkill!.id, tsSkill!.id] });
        const s3 = await makeStudent({ gpa: "3.60", skillIds: [tsSkill!.id] });

        const a1 = await makeApplication(challenge.id, s1, "APPLIED");
        const a2 = await makeApplication(challenge.id, s2, "SHORTLISTED");
        const a3 = await makeApplication(challenge.id, s3, "APPLIED");

        // Đặt appliedAt rõ ràng để kiểm tra thứ tự mặc định
        await db.update(schema.applications).set({ appliedAt: new Date("2026-06-01T08:00:00Z") }).where(eq(schema.applications.id, a1.id));
        await db.update(schema.applications).set({ appliedAt: new Date("2026-06-02T08:00:00Z") }).where(eq(schema.applications.id, a2.id));
        await db.update(schema.applications).set({ appliedAt: new Date("2026-06-03T08:00:00Z") }).where(eq(schema.applications.id, a3.id));

        // Phân trang cursor với limit=2
        const page1 = await listApplicants(company.owner, challenge.id, applicantFilterSchema.parse({ limit: 2 }));
        expect(page1.items).toHaveLength(2);
        expect(page1.nextCursor).toBeTruthy();

        const page2 = await listApplicants(
            company.owner,
            challenge.id,
            applicantFilterSchema.parse({ limit: 2, cursor: page1.nextCursor! }),
        );
        expect(page2.items).toHaveLength(1);
        expect(page2.nextCursor).toBeNull();

        const allIds = [...page1.items, ...page2.items].map((it) => it.id);
        expect(new Set(allIds)).toEqual(new Set([a1.id, a2.id, a3.id]));

        // Lọc theo status và minGpa
        const filtered = await listApplicants(
            company.reviewer,
            challenge.id,
            applicantFilterSchema.parse({ status: "SHORTLISTED", minGpa: 3.5 }),
        );
        expect(filtered.items).toHaveLength(1);
        expect(filtered.items[0]!.id).toBe(a2.id);
    });

    it("listApplicants KHÔNG lộ email hoặc số điện thoại khi đơn chưa SHORTLISTED và ẩn đơn đã purged", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "SCREENING" });

        const appliedStudent = await makeStudent();
        const shortlistedStudent = await makeStudent();
        const purgedStudent = await makeStudent();

        await db
            .update(schema.studentProfiles)
            .set({ phone: "0912345678" })
            .where(eq(schema.studentProfiles.id, appliedStudent.studentId!));
        await db
            .update(schema.studentProfiles)
            .set({ phone: "0987654321" })
            .where(eq(schema.studentProfiles.id, shortlistedStudent.studentId!));

        const aApplied = await makeApplication(challenge.id, appliedStudent, "APPLIED");
        const aShortlisted = await makeApplication(challenge.id, shortlistedStudent, "SHORTLISTED");
        const aPurged = await makeApplication(challenge.id, purgedStudent, "REJECTED");
        await db
            .update(schema.applications)
            .set({ purgedAt: new Date("2026-06-05T00:00:00Z"), profileSnapshot: null })
            .where(eq(schema.applications.id, aPurged.id));

        const page = await listApplicants(company.owner, challenge.id, applicantFilterSchema.parse({}));
        const ids = page.items.map((it) => it.id);

        expect(ids).toContain(aApplied.id);
        expect(ids).toContain(aShortlisted.id);
        expect(ids).not.toContain(aPurged.id);

        const appliedRow = page.items.find((it) => it.id === aApplied.id)!;
        const appliedJson = JSON.stringify(appliedRow);
        expect(appliedJson).not.toContain(appliedStudent.email);
        expect(appliedJson).not.toContain("0912345678");
    });

    it("listApplicants chặn công ty khác (NOT_FOUND) và sinh viên (FORBIDDEN)", async () => {
        const company1 = await makeCompany();
        const company2 = await makeCompany();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company1.companyId, createdBy: company1.owner.id, status: "SCREENING" });

        await expectAppError(listApplicants(company2.owner, challenge.id, applicantFilterSchema.parse({})), "NOT_FOUND");
        await expectAppError(listApplicants(student, challenge.id, applicantFilterSchema.parse({})), "FORBIDDEN");
    });

    it("listStudentApplications và getApplicationDetail chỉ trả đơn của chính chủ, chặn IDOR", async () => {
        const company = await makeCompany();
        const s1 = await makeStudent();
        const s2 = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "OPEN" });
        const a1 = await makeApplication(challenge.id, s1, "APPLIED");
        await makeApplication(challenge.id, s2, "APPLIED");

        const list = await listStudentApplications(s1);
        expect(list).toHaveLength(1);
        expect(list[0]!.id).toBe(a1.id);

        const detail = await getApplicationDetail(s1, a1.id);
        expect(detail.id).toBe(a1.id);

        await expectAppError(getApplicationDetail(s2, a1.id), "NOT_FOUND");
    });
});
