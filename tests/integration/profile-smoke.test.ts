import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
    headers: async () => new Headers(),
}));

import { GET as downloadSignedFile } from "@/app/api/v1/files/[token]/route";
import { db, schema } from "@/lib/db";
import { LocalStorageDriver, verifyFileToken } from "@/lib/storage";
import {
    getCompanyPublicProfile,
    inviteMember,
    removeMember,
    updateMemberRole,
} from "@/modules/company/service";
import { AppError } from "@/modules/common/errors";
import { getDownloadUrl, saveUpload } from "@/modules/files/service";
import { deleteMyData, exportMyData, registerUser } from "@/modules/identity/service";
import { createProject, updateProfile, updateSettings, upsertSkill } from "@/modules/student/service";
import { makeApplication, makeChallenge, makeCompany, makeSchool, makeSkills, makeStudent } from "./factories";

async function expectAppError(promise: Promise<unknown>, expectedCode: AppError["code"]): Promise<AppError> {
    try {
        await promise;
        expect.fail(`Kỳ vọng lỗi ${expectedCode} nhưng thành công`);
    } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).code).toBe(expectedCode);
        return err as AppError;
    }
}

describe("profile-smoke: đăng ký, hồ sơ, công ty và tải tệp", () => {
    it("đăng ký thật tạo student_profiles / companies PENDING + OWNER, chặn SCHOOL và chặn email trùng", async () => {
        await expectAppError(
            registerUser({
                name: "Admin giả mạo",
                email: "fake-school@ptit.edu.vn",
                password: "Password123!",
                role: "SCHOOL" as never,
            }),
            "VALIDATION",
        );

        const stuReg = await registerUser({
            name: "Nguyễn Văn An",
            email: "an.nv@ptit.edu.vn",
            password: "Password123!",
            role: "STUDENT",
        });
        expect(stuReg.user.role).toBe("STUDENT");
        expect(stuReg.studentId).toBeTruthy();

        await expectAppError(
            registerUser({
                name: "Nguyễn Văn An 2",
                email: "AN.NV@ptit.edu.vn",
                password: "Password123!",
                role: "STUDENT",
            }),
            "CONFLICT",
        );

        const compReg = await registerUser({
            name: "Trần Thị Bình",
            email: "hr@acme-vn.test",
            password: "Password123!",
            role: "COMPANY",
            companyName: "Công ty Công nghệ ACME",
        });
        expect(compReg.user.role).toBe("COMPANY");
        expect(compReg.companyId).toBeTruthy();

        const [compRow] = await db
            .select()
            .from(schema.companies)
            .where(eq(schema.companies.id, compReg.companyId!));
        expect(compRow?.status).toBe("PENDING");

        const [memberRow] = await db
            .select()
            .from(schema.companyMembers)
            .where(eq(schema.companyMembers.companyId, compReg.companyId!));
        expect(memberRow?.role).toBe("OWNER");
    });

    it("từ chối loại tệp giả (exe đổi đuôi .pdf) và tệp quá 20MB; kiểm tra token ký sai/hết hạn và IDOR tải tệp", async () => {
        const studentA = await makeStudent();
        const studentB = await makeStudent();
        const companyA = await makeCompany();

        const fakeExePdf = Buffer.concat([Buffer.from("MZ\x90\x00\x03\x00\x00\x00"), Buffer.alloc(64, 0)]);
        await expectAppError(
            saveUpload(studentA, {
                kind: "cv",
                file: fakeExePdf,
                originalName: "cv-fake.pdf",
                declaredMime: "application/pdf",
            }),
            "VALIDATION",
        );

        const binaryAsTxt = Buffer.from([0x41, 0x42, 0x00, 0x01, 0xff]);
        await expectAppError(
            saveUpload(studentA, {
                kind: "cv",
                file: binaryAsTxt,
                originalName: "notes.txt",
                declaredMime: "text/plain",
            }),
            "VALIDATION",
        );

        const oversized = Buffer.alloc(20 * 1024 * 1024 + 1, 0x20);
        await expectAppError(
            saveUpload(studentA, {
                kind: "cv",
                file: oversized,
                originalName: "big.txt",
                declaredMime: "text/plain",
            }),
            "VALIDATION",
        );

        const realPdf = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
        const uploadedCv = await saveUpload(studentA, {
            kind: "cv",
            file: realPdf,
            originalName: "cv-chinh-thuc.pdf",
            declaredMime: "application/pdf",
        });
        expect(uploadedCv.kind).toBe("cv");
        const cvId = (uploadedCv as { id: string }).id;

        // Sinh viên B và công ty chưa có đơn của A không được ký URL tải CV
        await expectAppError(getDownloadUrl(studentB, "cv", cvId), "NOT_FOUND");
        await expectAppError(getDownloadUrl(companyA.owner, "cv", cvId), "NOT_FOUND");

        // Chủ CV ký được URL hợp lệ và tải được qua route handler
        const signed = await getDownloadUrl(studentA, "cv", cvId);
        const token = signed.url.split("/").pop()!;
        const res = await downloadSignedFile(new Request(signed.url), { params: Promise.resolve({ token }) });
        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Disposition")).toContain("attachment");
        expect(res.headers.get("Cache-Control")).toBe("private, no-store");
        expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");

        // Token ký sai chữ ký bị từ chối
        const tampered = `${token.slice(0, -4)}AAAA`;
        expect(verifyFileToken(process.env.FILE_SIGN_SECRET!, tampered)).toBeNull();
        const tamperedRes = await downloadSignedFile(new Request("http://localhost:3000/api/v1/files/bad"), {
            params: Promise.resolve({ token: tampered }),
        });
        expect(tamperedRes.status).toBe(403);

        // Token hết hạn bị từ chối
        const driver = new LocalStorageDriver(process.env.STORAGE_LOCAL_DIR!, process.env.FILE_SIGN_SECRET!, "http://localhost:3000");
        const expiredUrl = await driver.signedUrl("cvs/test.pdf", "test.pdf", -10);
        const expiredToken = expiredUrl.split("/").pop()!;
        expect(verifyFileToken(process.env.FILE_SIGN_SECRET!, expiredToken)).toBeNull();
        const expiredRes = await downloadSignedFile(new Request(expiredUrl), {
            params: Promise.resolve({ token: expiredToken }),
        });
        expect(expiredRes.status).toBe(403);
    });

    it("hồ sơ sinh viên, quyền riêng tư, thống kê công ty công khai, thành viên và xóa dữ liệu cá nhân", async () => {
        const { faculty, major } = await makeSchool();
        const skills = await makeSkills(["TypeScript", "PostgreSQL", "Docker"]);
        const student = await makeStudent({ completeness: 0, gpa: null });
        const company = await makeCompany();

        const updated = await updateProfile(student, {
            facultyId: faculty.id,
            majorId: major.id,
            yearOfStudy: 3,
            phone: "0987654321",
            headline: "Sinh viên CNTT",
            bio: "Xây dựng dịch vụ backend",
            goal: "Thực tập Backend Engineer",
            githubUrl: "https://github.com/ptit-student",
        });
        expect(updated.completeness).toBeGreaterThan(0);
        expect(updated.contentHash).toBeTruthy();

        for (const sk of skills) {
            await upsertSkill(student, { skillId: sk.id, level: 4, evidenceUrl: "https://github.com/ptit-student/demo" });
        }
        await createProject(student, {
            kind: "PROJECT",
            title: "Hệ thống JobConnect",
            description: "Backend API với Drizzle ORM",
            skillIds: [skills[0]!.id],
        });

        const settings = await updateSettings(student, { shareResultsEnabled: true, aiScoreVisible: false });
        expect(settings.shareResultsEnabled).toBe(true);
        expect(settings.aiScoreVisible).toBe(false);

        const consentRows = await db.select().from(schema.consents).where(eq(schema.consents.userId, student.id));
        expect(consentRows.length).toBeGreaterThanOrEqual(2);

        // Thống kê công ty công khai: không lộ taxCode, tính tỷ lệ đúng hạn & số sinh viên đã tuyển
        await db
            .update(schema.companies)
            .set({ taxCode: "0101234567" })
            .where(eq(schema.companies.id, company.companyId));
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "CLOSED",
            resultsDueAt: new Date(Date.now() - 1000),
        });
        await db
            .update(schema.challenges)
            .set({ resultsPublishedAt: new Date(Date.now() - 5000) })
            .where(eq(schema.challenges.id, challenge.id));
        await makeApplication(challenge.id, student, "SELECTED");

        const pub = await getCompanyPublicProfile(company.companyId);
        expect((pub.company as Record<string, unknown>).taxCode).toBeUndefined();
        expect(pub.stats.onTimeResultRate).toBe(1);
        expect(pub.stats.hiredStudentsCount).toBe(1);

        // Thành viên công ty: chặn email không phải COMPANY và chặn xóa/hạ quyền OWNER cuối cùng
        await expectAppError(inviteMember(company.owner, { email: "missing@company.test", role: "RECRUITER" }), "VALIDATION");
        await expectAppError(updateMemberRole(company.owner, company.owner.id, "RECRUITER"), "CONFLICT");
        await expectAppError(removeMember(company.owner, company.owner.id), "CONFLICT");

        // Xuất & xóa dữ liệu cá nhân: ẩn danh user, giữ audit_logs
        const exported = await exportMyData(student);
        expect(exported.student).toBeTruthy();

        await deleteMyData(student);
        const [anonUser] = await db.select().from(schema.users).where(eq(schema.users.id, student.id));
        expect(anonUser?.email).toBe(`deleted-${student.id}@deleted.local`);
        expect(anonUser?.status).toBe("LOCKED");
        const profilesLeft = await db.select().from(schema.studentProfiles).where(eq(schema.studentProfiles.userId, student.id));
        expect(profilesLeft).toHaveLength(0);
        const audits = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.actorId, student.id));
        expect(audits.length).toBeGreaterThan(0);
    });
});
