import ExcelJS from "exceljs";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/mailer", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/mailer")>();
    return {
        ...actual,
        sendMailNow: vi.fn(async () => undefined),
    };
});

import { db, schema } from "@/lib/db";
import { sendMailNow } from "@/lib/mailer";
import { getStorage } from "@/lib/storage";
import { createExport, getExport } from "@/modules/report/exports-service";
import { sanitizeExcelCell } from "@/modules/report/export";
import { handleExportExcel } from "@/worker/handlers/export";
import { handleMailSend } from "@/worker/handlers/mail";
import { handleRetentionPurge } from "@/worker/handlers/retention";
import { handleSchedulerTick } from "@/worker/handlers/scheduler";
import { makeApplication, makeChallenge, makeCompany, makeSchool, makeSchoolStaff, makeSkills, makeStudent } from "./factories";
import { expectCode, notificationsOf } from "./factories-challenge";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

async function readWorkbookFromStorage(fileKey: string): Promise<ExcelJS.Workbook> {
    const buf = await getStorage().read(fileKey);
    expect(buf, `file ${fileKey} phải tồn tại trong storage`).not.toBeNull();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    return wb;
}

describe("worker handlers & excel exports", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("mail handler gọi sendMailNow với đúng payload", async () => {
        const msg = {
            to: "student@test.local",
            subject: "Nhắc hạn nộp bài",
            html: "<p>Nội dung</p>",
            text: "Nội dung",
        };
        await handleMailSend(msg);
        expect(sendMailNow).toHaveBeenCalledTimes(1);
        expect(sendMailNow).toHaveBeenCalledWith(msg);
    });

    it("scheduler.tick nhắc hạn 72h và 24h đúng thời điểm với clock giả và chạy hai lần không trùng thông báo", async () => {
        const company = await makeCompany();
        const studentShortlisted = await makeStudent();
        const studentSubmitted = await makeStudent();
        const base = new Date("2026-06-10T10:00:00.000Z");
        const submitDeadline = new Date(base.getTime() + 100 * HOUR);

        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
            opensAt: new Date(base.getTime() - 10 * DAY),
            applyDeadline: new Date(base.getTime() - 5 * DAY),
            workStartsAt: new Date(base.getTime() - 2 * DAY),
            submitDeadline,
        });

        const appShortlisted = await makeApplication(challenge.id, studentShortlisted, "SHORTLISTED");
        await makeApplication(challenge.id, studentSubmitted, "SUBMITTED");

        // Còn 80 giờ (> 72h): chưa nhắc
        const r0 = await handleSchedulerTick(new Date(submitDeadline.getTime() - 80 * HOUR));
        expect(r0.reminders).toEqual({ sent72h: 0, sent24h: 0 });
        expect(await notificationsOf(studentShortlisted.id)).toHaveLength(0);

        // Còn 50 giờ (trong cửa sổ 72h): gửi nhắc 72h cho SHORTLISTED, không gửi cho SUBMITTED
        const at50h = new Date(submitDeadline.getTime() - 50 * HOUR);
        const r1 = await handleSchedulerTick(at50h);
        expect(r1.reminders).toEqual({ sent72h: 1, sent24h: 0 });

        // Chạy lại lần 2 cùng mốc thời gian: idempotent, không tạo thêm thông báo
        const r1Again = await handleSchedulerTick(at50h);
        expect(r1Again.reminders).toEqual({ sent72h: 0, sent24h: 0 });

        const notifsAfter72h = await notificationsOf(studentShortlisted.id);
        expect(notifsAfter72h).toHaveLength(1);
        expect(notifsAfter72h[0]!.dedupeKey).toBe(`deadline:${appShortlisted.id}:72h`);
        expect(notifsAfter72h[0]!.type).toBe("DEADLINE_REMINDER");
        expect(await notificationsOf(studentSubmitted.id)).toHaveLength(0);

        // Còn 12 giờ (trong cửa sổ 24h): gửi nhắc 24h một lần duy nhất
        const at12h = new Date(submitDeadline.getTime() - 12 * HOUR);
        const r2 = await handleSchedulerTick(at12h);
        expect(r2.reminders).toEqual({ sent72h: 0, sent24h: 1 });

        const r2Again = await handleSchedulerTick(at12h);
        expect(r2Again.reminders).toEqual({ sent72h: 0, sent24h: 0 });

        const notifsAfter24h = await notificationsOf(studentShortlisted.id);
        expect(notifsAfter24h).toHaveLength(2);
        expect(notifsAfter24h.map((n) => n.dedupeKey).sort()).toEqual([
            `deadline:${appShortlisted.id}:24h`,
            `deadline:${appShortlisted.id}:72h`,
        ]);
    });

    it("scheduler.tick cảnh báo trễ kết quả một lần cho công ty và mọi SCHOOL, chạy lại không trùng", async () => {
        const company = await makeCompany();
        const school1 = await makeSchoolStaff();
        const school2 = await makeSchoolStaff();
        const now = new Date("2026-06-20T12:00:00.000Z");

        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
            opensAt: new Date(now.getTime() - 30 * DAY),
            applyDeadline: new Date(now.getTime() - 25 * DAY),
            workStartsAt: new Date(now.getTime() - 24 * DAY),
            submitDeadline: new Date(now.getTime() - 16 * DAY),
            resultsDueAt: new Date(now.getTime() - 2 * DAY),
        });

        const first = await handleSchedulerTick(now);
        expect(first.overdue.alertedChallenges).toBe(1);

        // Chạy tick lần 2: không gửi trùng
        const second = await handleSchedulerTick(now);
        expect(second.overdue.alertedChallenges).toBe(0);
        expect(second.overdue.notificationsQueued).toBe(0);

        const expectedKey = `overdue:${challenge.id}`;
        for (const userId of [company.owner.id, company.recruiter.id, company.reviewer.id, school1.id, school2.id]) {
            const list = await notificationsOf(userId);
            const overdueNotifs = list.filter((n) => n.type === "RESULT_OVERDUE");
            expect(overdueNotifs).toHaveLength(1);
            expect(overdueNotifs[0]!.dedupeKey).toBe(expectedKey);
        }
    });

    it("retention.purge xóa bản sao hồ sơ và CV của đơn hết hạn lưu", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const now = new Date("2026-07-01T00:00:00.000Z");

        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "CLOSED",
        });

        const app = await makeApplication(challenge.id, student, "NOT_SELECTED");
        await db
            .update(schema.applications)
            .set({
                profileSnapshot: { headline: "Old snapshot" },
                cvCopyKey: `applications/${app.id}/cv-test.pdf`,
                cvCopyName: "cv-test.pdf",
                retainConsent: false,
                retentionExpiresAt: new Date(now.getTime() - HOUR),
            })
            .where(eq(schema.applications.id, app.id));

        const res = await handleRetentionPurge({}, now);
        expect(res.purged).toBe(1);

        const [updated] = await db.select().from(schema.applications).where(eq(schema.applications.id, app.id));
        expect(updated!.purgedAt).not.toBeNull();
        expect(updated!.profileSnapshot).toBeNull();
        expect(updated!.cvCopyKey).toBeNull();
    });

    it("export applicants tạo file xlsx đúng, chặn công thức độc hại (= + - @), và người khác không lấy được export", async () => {
        const { major, faculty } = await makeSchool();
        const company = await makeCompany();
        const otherCompany = await makeCompany();
        const school = await makeSchoolStaff();
        const skills = await makeSkills();

        const evilStudent = await makeStudent({ facultyId: faculty.id, majorId: major.id, gpa: "3.75", skillIds: [skills[0]!.id] });
        await db.update(schema.users).set({ name: "=CMD|' /C calc'!A0" }).where(eq(schema.users.id, evilStudent.id));
        await db.update(schema.majors).set({ name: "+SUM(A1:A2)" }).where(eq(schema.majors.id, major.id));

        const hiddenAiStudent = await makeStudent({ facultyId: faculty.id, majorId: major.id, gpa: "3.50" });
        await db.update(schema.users).set({ name: "@HYPERLINK(1)" }).where(eq(schema.users.id, hiddenAiStudent.id));
        await db
            .update(schema.studentProfiles)
            .set({ aiScoreVisible: false })
            .where(eq(schema.studentProfiles.id, hiddenAiStudent.studentId!));

        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            gpaFilter: 3.0,
        });

        await makeApplication(challenge.id, evilStudent, "APPLIED");
        await makeApplication(challenge.id, hiddenAiStudent, "SHORTLISTED");

        // Công ty khác không được tạo export cho bài toán này
        await expectCode(createExport(otherCompany.owner, "applicants", { challengeId: challenge.id }), "NOT_FOUND");
        // Sinh viên bị từ chối
        await expectCode(createExport(evilStudent, "applicants", { challengeId: challenge.id }), "FORBIDDEN");

        // Chủ sở hữu công ty tạo export
        const { id } = await createExport(company.owner, "applicants", { challengeId: challenge.id });
        const pending = await getExport(company.owner, id);
        expect(pending.status).toBe("PENDING");
        expect(pending.downloadUrl).toBeUndefined();

        // Chạy worker handler trực tiếp
        const result = await handleExportExcel({ exportId: id });
        expect(result.status).toBe("DONE");
        expect(result.fileKey).toBe(`exports/${id}.xlsx`);

        // Chủ job lấy được downloadUrl và nhận thông báo EXPORT_READY
        const done = await getExport(company.owner, id);
        expect(done.status).toBe("DONE");
        expect(done.downloadUrl).toContain("/api/v1/files/");

        const ownerNotifs = await notificationsOf(company.owner.id);
        expect(ownerNotifs.some((n) => n.type === "EXPORT_READY" && n.dedupeKey === `export-ready:${id}`)).toBe(true);

        // Người khác (kể cả recruiter cùng công ty, công ty khác, hoặc SCHOOL) KHÔNG lấy được export của owner
        await expectCode(getExport(company.recruiter, id), "NOT_FOUND");
        await expectCode(getExport(otherCompany.owner, id), "NOT_FOUND");
        await expectCode(getExport(school, id), "NOT_FOUND");

        // Đọc file xlsx kiểm tra cột GPA và chống công thức độc hại
        const wb = await readWorkbookFromStorage(result.fileKey!);
        const sheet = wb.getWorksheet("Ứng viên");
        expect(sheet).toBeDefined();

        const headerValues = (sheet!.getRow(1).values as unknown[]).slice(1);
        expect(headerValues).toContain("GPA");

        const rows: unknown[][] = [];
        sheet!.eachRow((row, rowNumber) => {
            if (rowNumber > 1) rows.push((row.values as unknown[]).slice(1));
        });
        expect(rows).toHaveLength(2);

        const evilRow = rows.find((r) => String(r[0]).includes("CMD"));
        expect(evilRow).toBeDefined();
        expect(evilRow![0]).toBe("'=CMD|' /C calc'!A0");
        expect(evilRow![1]).toBe("'+SUM(A1:A2)");
        expect(evilRow![2]).toBe(3.75);

        const hiddenRow = rows.find((r) => String(r[0]).includes("HYPERLINK"));
        expect(hiddenRow).toBeDefined();
        expect(hiddenRow![0]).toBe("'@HYPERLINK(1)");
        expect(hiddenRow![3]).toBe("Không dùng điểm AI");
        expect(hiddenRow![4]).toBe("Không dùng điểm AI");

        // Kiểm tra hàm sanitizeExcelCell với ký tự '-'
        expect(sanitizeExcelCell("-2+3")).toBe("'-2+3");
        expect(sanitizeExcelCell("Nguyễn Văn A")).toBe("Nguyễn Văn A");
        expect(sanitizeExcelCell(9.5)).toBe(9.5);
    });

    it("export ranking, students, companies, audit, report-term kiểm quyền SCHOOL và xuất đủ sheet", async () => {
        const { faculty, major } = await makeSchool();
        const company = await makeCompany();
        const school = await makeSchoolStaff();
        const student = await makeStudent({ facultyId: faculty.id, majorId: major.id });

        // Công ty không được xuất các báo cáo chỉ dành cho SCHOOL
        for (const schoolKind of ["students", "companies", "audit", "report-term"] as const) {
            await expectCode(createExport(company.owner, schoolKind, {}), "FORBIDDEN");
        }

        // Tạo bài toán + kết quả để test export ranking
        const { challenge, criteria } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "CLOSED",
        });
        const app = await makeApplication(challenge.id, student, "GRADED");
        await db.insert(schema.results).values({
            applicationId: app.id,
            challengeId: challenge.id,
            total: "8.50",
            rank: 1,
            breakdown: criteria.map((c) => ({ criterionId: c.id, name: c.name, weight: c.weight, category: c.category, avg: 8.5 })),
            gradersCount: 1,
            feedback: "Tốt",
            publishedAt: new Date(),
        });

        const rankExport = await createExport(company.owner, "ranking", { challengeId: challenge.id });
        const rankDone = await handleExportExcel({ exportId: rankExport.id });
        expect(rankDone.status).toBe("DONE");
        const rankWb = await readWorkbookFromStorage(rankDone.fileKey!);
        const rankSheet = rankWb.getWorksheet("Bảng xếp hạng");
        expect(rankSheet).toBeDefined();
        expect(rankSheet!.rowCount).toBe(2);

        // SCHOOL xuất report-term có đủ 3 sheet (Theo khoa, Theo ngành, Theo doanh nghiệp)
        const termExport = await createExport(school, "report-term", {});
        const termDone = await handleExportExcel({ exportId: termExport.id });
        expect(termDone.status).toBe("DONE");
        const termWb = await readWorkbookFromStorage(termDone.fileKey!);
        expect(termWb.worksheets.map((w) => w.name)).toEqual(["Theo khoa", "Theo ngành", "Theo doanh nghiệp"]);

        // SCHOOL xuất students, companies, audit
        for (const kind of ["students", "companies", "audit"] as const) {
            const { id } = await createExport(school, kind, {});
            const done = await handleExportExcel({ exportId: id });
            expect(done.status).toBe("DONE");
            const [row] = await db
                .select({ status: schema.exportJobs.status })
                .from(schema.exportJobs)
                .where(and(eq(schema.exportJobs.id, id), eq(schema.exportJobs.userId, school.id)));
            expect(row!.status).toBe("DONE");
        }
    });
});
