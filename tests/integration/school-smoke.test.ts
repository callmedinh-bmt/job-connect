import { verifyPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { db, pool, schema } from "@/lib/db";
import { newId } from "@/lib/ids";
import { getQueue } from "@/lib/queue";
import { redis } from "@/lib/redis";
import { AppError } from "@/modules/common/errors";
import * as schoolService from "@/modules/school/service";
import { makeApplication, makeChallenge, makeCompany, makeSchool, makeSchoolStaff, makeSkills, makeStudent } from "./factories";

async function expectForbidden(fn: Promise<unknown>) {
    await expect(fn).rejects.toMatchObject({ code: "FORBIDDEN" });
}

async function buildExcelBuffer(rows: Array<Array<string | number | null>>): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("SinhVien");
    for (const r of rows) ws.addRow(r);
    const out = await wb.xlsx.writeBuffer();
    return Buffer.from(out as ArrayBuffer);
}

describe("school module smoke & integration tests", () => {
    it("từ chối FORBIDDEN mọi hàm quản trị của service khi không phải SCHOOL", async () => {
        const student = await makeStudent();
        const { owner, companyId } = await makeCompany();
        const fakeId = newId();

        for (const nonSchool of [student, owner]) {
            await expectForbidden(schoolService.listCompanies(nonSchool));
            await expectForbidden(schoolService.getCompanyDetail(nonSchool, companyId));
            await expectForbidden(schoolService.verifyCompany(nonSchool, companyId));
            await expectForbidden(schoolService.rejectCompany(nonSchool, companyId, "Thiếu giấy phép"));
            await expectForbidden(schoolService.suspendCompany(nonSchool, companyId, "Vi phạm"));
            await expectForbidden(schoolService.listStudents(nonSchool));
            await expectForbidden(schoolService.verifyStudent(nonSchool, student.studentId!));
            await expectForbidden(schoolService.verifyStudents(nonSchool, [student.studentId!]));
            await expectForbidden(schoolService.lockUser(nonSchool, student.id));
            await expectForbidden(schoolService.unlockUser(nonSchool, student.id));
            await expectForbidden(schoolService.importStudentsFromExcel(nonSchool, Buffer.from([]), "preview"));
            await expectForbidden(schoolService.listFaculties(nonSchool));
            await expectForbidden(schoolService.createFaculty(nonSchool, { name: "Khoa A", code: "KA" }));
            await expectForbidden(schoolService.updateFaculty(nonSchool, fakeId, { name: "Khoa B" }));
            await expectForbidden(schoolService.deleteFaculty(nonSchool, fakeId));
            await expectForbidden(schoolService.listMajors(nonSchool));
            await expectForbidden(schoolService.createMajor(nonSchool, { facultyId: fakeId, name: "Ngành A", code: "NA" }));
            await expectForbidden(schoolService.updateMajor(nonSchool, fakeId, { name: "Ngành B" }));
            await expectForbidden(schoolService.deleteMajor(nonSchool, fakeId));
            await expectForbidden(schoolService.listSkills(nonSchool));
            await expectForbidden(schoolService.createSkill(nonSchool, { name: "Rust", category: "Ngôn ngữ" }));
            await expectForbidden(schoolService.updateSkill(nonSchool, fakeId, { name: "Rust 2" }));
            await expectForbidden(schoolService.deleteSkill(nonSchool, fakeId));
            await expectForbidden(schoolService.getSettings(nonSchool));
            await expectForbidden(schoolService.updateSetting(nonSchool, "challenge.maxEstimatedHours", 30));
            await expectForbidden(schoolService.listStaff(nonSchool));
            await expectForbidden(schoolService.createStaffAccount(nonSchool, { name: "Cán bộ", email: "cb@ptit.edu.vn" }));
            await expectForbidden(schoolService.lockStaffAccount(nonSchool, fakeId));
            await expectForbidden(schoolService.unlockStaffAccount(nonSchool, fakeId));
            await expectForbidden(schoolService.queryAuditLogs(nonSchool));
            await expectForbidden(schoolService.listActiveChallenges(nonSchool));
            await expectForbidden(schoolService.listOverdueResults(nonSchool));
            await expectForbidden(schoolService.listAppeals(nonSchool));
            await expectForbidden(schoolService.getAppealDetail(nonSchool, fakeId));
            await expectForbidden(schoolService.resolveAppeal(nonSchool, fakeId, "UPHELD", "Giữ nguyên"));
            await expectForbidden(schoolService.listViolationReports(nonSchool));
            await expectForbidden(schoolService.resolveViolationReport(nonSchool, fakeId, { status: "RESOLVED", resolution: "Đã xử lý" }));
            await expectForbidden(schoolService.getAiScoreDistribution(nonSchool));
            await expectForbidden(schoolService.listMatchFeedback(nonSchool));
            await expectForbidden(schoolService.markMatchFeedbackReviewed(nonSchool, fakeId));
            await expectForbidden(schoolService.listAlgorithmVersions(nonSchool));
            await expectForbidden(
                schoolService.createAlgorithmVersion(nonSchool, {
                    weights: { required: 40, content: 30, preferred: 15, conditions: 15 },
                    reason: "Test",
                }),
            );
            await expectForbidden(schoolService.setAiMatchingEnabled(nonSchool, false));
            await expectForbidden(schoolService.getQueueStatus(nonSchool));
        }

        const schoolStaff = await makeSchoolStaff();
        await expectForbidden(schoolService.reportViolation(schoolStaff, fakeId, "Test"));
    });

    it("verifyCompany ghi nhận trạng thái, company_verifications, audit_logs và gửi thông báo cho thành viên", async () => {
        const school = await makeSchoolStaff();
        const company = await makeCompany({ verified: false });

        await db.update(schema.companies).set({ name: "Công ty Ánh Dương Việt" }).where(eq(schema.companies.id, company.companyId));
        const foundUnaccented = await schoolService.listCompanies(school, { status: "PENDING", q: "anh duong" });
        expect(foundUnaccented.items).toHaveLength(1);

        await schoolService.verifyCompany(school, company.companyId, "Hồ sơ hợp lệ");

        const detail = await schoolService.getCompanyDetail(school, company.companyId);
        expect(detail.status).toBe("VERIFIED");
        expect(detail.verifiedAt).toBeTruthy();
        expect(detail.verifications[0]?.status).toBe("VERIFIED");

        const logs = await schoolService.queryAuditLogs(school, { entityType: "company", entityId: company.companyId });
        expect(logs.items.some((l) => l.action === "company.verify")).toBe(true);

        const notifs = await db
            .select()
            .from(schema.notifications)
            .where(eq(schema.notifications.userId, company.owner.id));
        expect(notifs.some((n) => n.type === "COMPANY_VERIFICATION")).toBe(true);

        await expect(schoolService.suspendCompany(school, company.companyId, "   ")).rejects.toBeInstanceOf(AppError);
        await schoolService.suspendCompany(school, company.companyId, "Chậm công bố nhiều lần");
        const afterSuspend = await schoolService.getCompanyDetail(school, company.companyId);
        expect(afterSuspend.status).toBe("SUSPENDED");
    });

    it("importStudentsFromExcel: preview không ghi DB và báo lỗi đúng dòng; commit chỉ nhập dòng hợp lệ", async () => {
        const school = await makeSchoolStaff();
        const { faculty, major } = await makeSchool();
        const existingStudent = await makeStudent({ facultyId: faculty.id, majorId: major.id });
        const [existingProfile] = await db
            .select({ studentCode: schema.studentProfiles.studentCode })
            .from(schema.studentProfiles)
            .where(eq(schema.studentProfiles.id, existingStudent.studentId!));

        const buffer = await buildExcelBuffer([
            ["MSSV", "Họ tên", "Email", "Khoa", "Ngành", "Năm học"],
            ["B22DCCN001", "Nguyễn Văn An", "an.b22@ptit.edu.vn", faculty.code, major.code, 3],
            ["", "Thiếu Mã", "thieuma@ptit.edu.vn", faculty.code, major.code, 2],
            ["B22DCCN003", "Email Sai", "not-an-email", faculty.code, major.code, 2],
            ["B22DCCN004", "Khoa Lạ", "khoala@ptit.edu.vn", "KHOA_KHONG_CO", major.code, 2],
            ["B22DCCN005", "Ngành Lạ", "nganhla@ptit.edu.vn", faculty.code, "NGANH_KHONG_CO", 2],
            ["B22DCCN001", "Trùng MSSV Trong File", "trungfile@ptit.edu.vn", faculty.code, major.code, 2],
            [existingProfile!.studentCode!, "Trùng MSSV DB", existingStudent.email, faculty.code, major.code, 2],
        ]);

        const usersBefore = await db.select({ id: schema.users.id }).from(schema.users);
        const preview = await schoolService.importStudentsFromExcel(school, buffer, "preview");
        const usersAfterPreview = await db.select({ id: schema.users.id }).from(schema.users);

        expect(usersAfterPreview).toHaveLength(usersBefore.length);
        expect(preview.totalRows).toBe(7);
        expect(preview.validCount).toBe(1);
        expect(preview.invalidCount).toBe(6);
        expect(preview.rows[1]?.errors).toContain("Thiếu MSSV");
        expect(preview.rows[2]?.errors).toContain("Email không hợp lệ");
        expect(preview.rows[3]?.errors).toContain("Khoa không tồn tại");
        expect(preview.rows[4]?.errors).toContain("Ngành không tồn tại");
        expect(preview.rows[5]?.errors).toContain("Trùng MSSV trong tệp");
        expect(preview.rows[6]?.errors).toEqual(expect.arrayContaining(["Trùng MSSV đã tồn tại trên hệ thống", "Trùng email đã tồn tại trên hệ thống"]));

        const committed = await schoolService.importStudentsFromExcel(school, buffer, "commit");
        expect(committed.importedCount).toBe(1);
        expect(committed.skippedCount).toBe(6);

        const [importedUser] = await db.select().from(schema.users).where(eq(schema.users.email, "an.b22@ptit.edu.vn"));
        expect(importedUser).toBeTruthy();
        const [importedAccount] = await db.select().from(schema.accounts).where(eq(schema.accounts.userId, importedUser!.id));
        expect(importedAccount?.providerId).toBe("credential");
        expect(importedAccount?.password).toBeTruthy();

        const [importedProfile] = await db
            .select()
            .from(schema.studentProfiles)
            .where(eq(schema.studentProfiles.userId, importedUser!.id));
        expect(importedProfile?.verifiedAt).toBeTruthy();
        expect(importedProfile?.verifiedBy).toBe(school.id);

        const verifRows = await db.select().from(schema.verifications).where(eq(schema.verifications.value, importedUser!.id));
        expect(verifRows.some((v) => v.identifier.startsWith("reset-password:"))).toBe(true);
    });

    it("lockUser xóa phiên trong DB sessions và Redis auth:*", async () => {
        const school = await makeSchoolStaff();
        const student = await makeStudent();
        const token = "test-session-token-123";

        await db.insert(schema.sessions).values({
            id: newId(),
            token,
            userId: student.id,
            expiresAt: new Date(Date.now() + 86_400_000),
        });
        await redis.set(`auth:${token}`, JSON.stringify({ userId: student.id }), "EX", 3600);
        await redis.set(`auth:active-sessions-${student.id}`, JSON.stringify([{ token, expiresAt: Date.now() + 3600_000 }]), "EX", 3600);

        await schoolService.lockUser(school, student.id, "Vi phạm nội quy");

        const [lockedUser] = await db.select().from(schema.users).where(eq(schema.users.id, student.id));
        expect(lockedUser?.status).toBe("LOCKED");

        const dbSessions = await db.select().from(schema.sessions).where(eq(schema.sessions.userId, student.id));
        expect(dbSessions).toHaveLength(0);
        expect(await redis.get(`auth:${token}`)).toBeNull();
        expect(await redis.get(`auth:active-sessions-${student.id}`)).toBeNull();

        await schoolService.unlockUser(school, student.id);
        const [unlocked] = await db.select().from(schema.users).where(eq(schema.users.id, student.id));
        expect(unlocked?.status).toBe("ACTIVE");
    });

    it("audit_logs bất biến: chặn UPDATE và DELETE bằng trigger PostgreSQL", async () => {
        const school = await makeSchoolStaff();
        const company = await makeCompany({ verified: false });
        await schoolService.verifyCompany(school, company.companyId);

        const logs = await schoolService.queryAuditLogs(school, { entityId: company.companyId });
        const targetLog = logs.items[0] as { id: string };
        expect(targetLog).toBeTruthy();

        await expect(pool.query(`UPDATE audit_logs SET action = 'tampered' WHERE id = $1`, [targetLog.id])).rejects.toThrow();
        await expect(pool.query(`DELETE FROM audit_logs WHERE id = $1`, [targetLog.id])).rejects.toThrow();
    });

    it("danh mục, cài đặt, tài khoản cán bộ, giám sát, báo cáo vi phạm, AI governance và hàng đợi", async () => {
        const school = await makeSchoolStaff();
        const { school: schoolRow, faculty, major } = await makeSchool();
        const [skill] = await makeSkills(["Go"]);

        // Danh mục: xóa khi đang dùng -> CONFLICT
        const student = await makeStudent({ facultyId: faculty.id, majorId: major.id, skillIds: [skill!.id] });
        await expect(schoolService.deleteFaculty(school, faculty.id)).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(schoolService.deleteMajor(school, major.id)).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(schoolService.deleteSkill(school, skill!.id)).rejects.toMatchObject({ code: "CONFLICT" });

        const createdFac = await schoolService.createFaculty(school, { schoolId: schoolRow.id, name: "Khoa Điện tử", code: "DT" });
        await schoolService.updateFaculty(school, createdFac.id, { name: "Khoa Điện tử Viễn thông" });
        const createdMaj = await schoolService.createMajor(school, { facultyId: createdFac.id, name: "Kỹ thuật máy tính", code: "KTMT" });
        await schoolService.updateMajor(school, createdMaj.id, { name: "Kỹ thuật máy tính 2" });
        await schoolService.deleteMajor(school, createdMaj.id);
        await schoolService.deleteFaculty(school, createdFac.id);

        const createdSkill = await schoolService.createSkill(school, { name: "Rust Lang", category: "Ngôn ngữ" });
        await schoolService.updateSkill(school, createdSkill.id, { category: "Hệ thống" });
        await schoolService.deleteSkill(school, createdSkill.id);

        // Cài đặt & từ chối doanh nghiệp
        await schoolService.updateSetting(school, "challenge.maxEstimatedHours", 32);
        const settings = await schoolService.getSettings(school);
        expect(settings["challenge.maxEstimatedHours"]).toBe(32);

        const pendingCo = await makeCompany({ verified: false });
        await expect(schoolService.rejectCompany(school, pendingCo.companyId, "")).rejects.toMatchObject({ code: "VALIDATION" });
        await schoolService.rejectCompany(school, pendingCo.companyId, "Mã số thuế không khớp");
        expect((await schoolService.getCompanyDetail(school, pendingCo.companyId)).status).toBe("REJECTED");

        // Xác minh sinh viên hàng loạt
        const unverifiedStudent = await makeStudent({ verified: false, facultyId: faculty.id, majorId: major.id });
        const batchRes = await schoolService.verifyStudents(school, [unverifiedStudent.studentId!, student.studentId!]);
        expect(batchRes.verified).toBe(1);

        // Tài khoản cán bộ
        const staff = await schoolService.createStaffAccount(school, { name: "Cán bộ mới", email: "canbo.moi@ptit.edu.vn" });
        expect(staff.temporaryPassword.length).toBeGreaterThanOrEqual(8);
        const [staffAcc] = await db.select().from(schema.accounts).where(eq(schema.accounts.userId, staff.id));
        expect(await verifyPassword({ hash: staffAcc!.password!, password: staff.temporaryPassword })).toBe(true);
        await schoolService.lockStaffAccount(school, staff.id, "Tạm nghỉ");
        await schoolService.unlockStaffAccount(school, staff.id);

        // Giám sát, phúc tra & báo cáo vi phạm
        const company = await makeCompany({ verified: true });
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
            resultsDueAt: new Date(Date.now() - 7200_000),
        });
        const active = await schoolService.listActiveChallenges(school);
        expect(active.items.some((c) => c.id === challenge.id)).toBe(true);
        const overdue = await schoolService.listOverdueResults(school);
        expect(overdue.items.some((c) => c.id === challenge.id)).toBe(true);

        const report = await schoolService.reportViolation(student, challenge.id, "Mô tả bài toán không rõ ràng");
        await schoolService.resolveViolationReport(school, report.id, { status: "RESOLVED", resolution: "Đã nhắc nhở doanh nghiệp" });
        const reportsPage = await schoolService.listViolationReports(school, { status: "RESOLVED" });
        expect(reportsPage.items).toHaveLength(1);

        // AI governance: phản hồi AI, tạo version mới không sửa match_scores SNAPSHOT cũ
        const app = await makeApplication(challenge.id, student, "SELECTED");
        const [appealRow] = await db
            .insert(schema.appeals)
            .values({ applicationId: app.id, challengeId: challenge.id, reason: "Xem xét lại tiêu chí 1", status: "OPEN" })
            .returning();
        const appealsPage = await schoolService.listAppeals(school, { status: "OPEN" });
        expect(appealsPage.items).toHaveLength(1);
        const appealDetail = await schoolService.getAppealDetail(school, appealRow!.id);
        expect(appealDetail.id).toBe(appealRow!.id);
        await schoolService.resolveAppeal(school, appealRow!.id, "UPHELD", "Điểm chấm chính xác");

        const [fbRow] = await db
            .insert(schema.matchFeedback)
            .values({ userId: student.id, challengeId: challenge.id, studentId: student.studentId!, message: "Điểm kỹ năng chưa khớp" })
            .returning();
        await schoolService.markMatchFeedbackReviewed(school, fbRow!.id, "Đã ghi nhận");
        const reviewedFb = await schoolService.listMatchFeedback(school, { status: "REVIEWED" });
        expect(reviewedFb.items).toHaveLength(1);

        await db.insert(schema.matchScores).values({
            challengeId: challenge.id,
            studentId: student.studentId!,
            applicationId: app.id,
            kind: "SNAPSHOT",
            fitScore: 85,
            potentialScore: 88,
            components: { required: 90, content: 80, preferred: 80, conditions: 100 },
            explanation: { components: [], matchedSkills: [], missingSkills: [], actions: [], missingData: [] },
            algorithmVersion: 1,
            modelVersion: "test",
            inputHash: "h1",
        });

        await expect(
            schoolService.createAlgorithmVersion(school, {
                weights: { required: 50, content: 50, preferred: 15, conditions: 15 },
                reason: "Sai tổng",
            }),
        ).rejects.toMatchObject({ code: "VALIDATION" });

        const newVer = await schoolService.createAlgorithmVersion(school, {
            weights: { required: 50, content: 20, preferred: 15, conditions: 15 },
            reason: "Ưu tiên kỹ năng bắt buộc",
        });
        expect(newVer.version).toBe(2);
        expect(await schoolService.listAlgorithmVersions(school)).toHaveLength(1);

        const [snapRow] = await db.select().from(schema.matchScores).where(eq(schema.matchScores.applicationId, app.id));
        expect(snapRow?.fitScore).toBe(85);
        expect(snapRow?.algorithmVersion).toBe(1);

        const dist = await schoolService.getAiScoreDistribution(school);
        expect(dist.selectionRatesByBand.find((b) => b.band === "80-100")?.selectedCount).toBe(1);

        await schoolService.setAiMatchingEnabled(school, false);
        expect((await schoolService.getSettings(school))["match.enabled"]).toBe(false);

        // Phân trang cursor cho auditLogs
        const page1 = await schoolService.queryAuditLogs(school, { limit: 2 });
        expect(page1.items).toHaveLength(2);
        expect(page1.nextCursor).toBeTruthy();
        const page2 = await schoolService.queryAuditLogs(school, { limit: 2, cursor: page1.nextCursor! });
        expect(page2.items.length).toBeGreaterThan(0);

        // Queue status ẩn dữ liệu nhạy cảm của mail
        const failedJob = await getQueue().add("mail.send", {
            to: "secret@ptit.edu.vn",
            subject: "Đặt lại mật khẩu",
            html: "<p>token=SECRET_TOKEN</p>",
            text: "token=SECRET_TOKEN",
        });
        await failedJob.moveToFailed(new Error("SMTP down"), "0", false).catch(() => undefined);
        const queueStatus = await schoolService.getQueueStatus(school);
        for (const job of queueStatus.failed) {
            if (job.name === "mail.send") {
                expect(job.data.to).toBe("[REDACTED]");
                expect(job.data.html).toBeUndefined();
                expect(job.data.text).toBeUndefined();
            }
        }
    });
});
