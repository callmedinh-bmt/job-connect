import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import {
    cancelInterview,
    listInterviewsForCompany,
    listInterviewsForStudent,
    markDone,
    proposeInterview,
    reschedule,
    respondInterview,
} from "@/modules/interview/service";
import { makeApplication, makeChallenge, makeCompany, makeSchoolStaff, makeStudent } from "./factories";
import { auditOf, expectCode, getApplication, historyOf, notificationsOf } from "./factories-challenge";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe("interview service", () => {
    it("proposeInterview chuyển đơn GRADED → INTERVIEW, ghi audit, lịch sử và thông báo SV", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "GRADING" });
        const app = await makeApplication(challenge.id, student, "GRADED");

        const now = new Date("2026-06-01T08:00:00Z");
        const slot = new Date(now.getTime() + 2 * DAY);

        const iv = await proposeInterview(
            company.recruiter,
            app.id,
            { scheduledAt: slot, durationMinutes: 45, location: "https://meet.example.com/room-1" },
            { now },
        );

        expect(iv.status).toBe("PROPOSED");
        expect(iv.durationMinutes).toBe(45);

        const updatedApp = await getApplication(app.id);
        expect(updatedApp.status).toBe("INTERVIEW");

        const hist = await historyOf(app.id);
        expect(hist.some((h) => h.fromStatus === "GRADED" && h.toStatus === "INTERVIEW")).toBe(true);

        const audits = await auditOf(iv.id);
        expect(audits.some((a) => a.action === "interview.propose")).toBe(true);

        const notifs = await notificationsOf(student.id);
        expect(notifs.some((n) => n.type === "INTERVIEW")).toBe(true);
    });

    it("kiểm tra quyền chặt chẽ: REVIEWER/SV/SCHOOL → FORBIDDEN, công ty ngoài → NOT_FOUND", async () => {
        const companyA = await makeCompany();
        const companyB = await makeCompany();
        const student = await makeStudent();
        const school = await makeSchoolStaff();
        const { challenge } = await makeChallenge({ companyId: companyA.companyId, createdBy: companyA.owner.id, status: "GRADING" });
        const app = await makeApplication(challenge.id, student, "GRADED");
        const now = new Date("2026-06-01T08:00:00Z");
        const slot = new Date(now.getTime() + DAY);

        await expectCode(proposeInterview(companyA.reviewer, app.id, { scheduledAt: slot, location: "Online" }, { now }), "FORBIDDEN");
        await expectCode(proposeInterview(student, app.id, { scheduledAt: slot, location: "Online" }, { now }), "FORBIDDEN");
        await expectCode(proposeInterview(school, app.id, { scheduledAt: slot, location: "Online" }, { now }), "FORBIDDEN");
        await expectCode(proposeInterview(companyB.owner, app.id, { scheduledAt: slot, location: "Online" }, { now }), "NOT_FOUND");
    });

    it("chặn trạng thái đơn không hợp lệ, thời gian quá khứ và trùng lịch cùng sinh viên", async () => {
        const companyA = await makeCompany();
        const companyB = await makeCompany();
        const student = await makeStudent();
        const { challenge: ch1 } = await makeChallenge({ companyId: companyA.companyId, createdBy: companyA.owner.id, status: "GRADING" });
        const { challenge: ch2 } = await makeChallenge({ companyId: companyB.companyId, createdBy: companyB.owner.id, status: "GRADING" });
        const { challenge: ch3 } = await makeChallenge({ companyId: companyA.companyId, createdBy: companyA.owner.id, status: "OPEN" });

        const appApplied = await makeApplication(ch3.id, student, "APPLIED");
        const app1 = await makeApplication(ch1.id, student, "GRADED");
        const app2 = await makeApplication(ch2.id, student, "GRADED");

        const now = new Date("2026-06-01T08:00:00Z");
        const past = new Date(now.getTime() - HOUR);
        const slot1 = new Date("2026-06-03T09:00:00Z");

        await expectCode(proposeInterview(companyA.owner, app1.id, { scheduledAt: past, location: "Room 1" }, { now }), "VALIDATION");
        await expectCode(proposeInterview(companyA.owner, appApplied.id, { scheduledAt: slot1, location: "Room 1" }, { now }), "INVALID_TRANSITION");

        await proposeInterview(companyA.owner, app1.id, { scheduledAt: slot1, durationMinutes: 60, location: "Room 1" }, { now });

        // Trùng đơn đã có lịch đang hoạt động
        await expectCode(
            proposeInterview(companyA.owner, app1.id, { scheduledAt: new Date("2026-06-04T09:00:00Z"), durationMinutes: 30, location: "Room 2" }, { now }),
            "CONFLICT",
        );

        // Trùng giờ với lịch của công ty khác trên cùng 1 sinh viên (09:30 giao với 09:00-10:00)
        await expectCode(
            proposeInterview(companyB.owner, app2.id, { scheduledAt: new Date("2026-06-03T09:30:00Z"), durationMinutes: 30, location: "Room B" }, { now }),
            "CONFLICT",
        );

        // Khung giờ kế tiếp (10:00) không giao nhau → thành công
        const iv2 = await proposeInterview(
            companyB.owner,
            app2.id,
            { scheduledAt: new Date("2026-06-03T10:00:00Z"), durationMinutes: 30, location: "Room B" },
            { now },
        );
        expect(iv2.status).toBe("PROPOSED");
    });

    it("respondInterview (CONFIRM / REQUEST_RESCHEDULE), reschedule, cancelInterview, markDone & list", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const otherStudent = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "GRADING" });
        const app = await makeApplication(challenge.id, student, "GRADED");
        const now = new Date("2026-06-01T08:00:00Z");
        const t1 = new Date("2026-06-03T09:00:00Z");
        const t2 = new Date("2026-06-04T14:00:00Z");

        const iv = await proposeInterview(company.owner, app.id, { scheduledAt: t1, durationMinutes: 30, location: "Phòng 301" }, { now });

        // Sinh viên khác không thấy → NOT_FOUND
        await expectCode(respondInterview(otherStudent, iv.id, "CONFIRM", undefined, { now }), "NOT_FOUND");
        // Doanh nghiệp gọi respond → FORBIDDEN
        await expectCode(respondInterview(company.owner, iv.id, "CONFIRM", undefined, { now }), "FORBIDDEN");

        // SV xin đổi giờ
        const req = await respondInterview(student, iv.id, "REQUEST_RESCHEDULE", "Em có lịch thi sáng thứ 4", { now });
        expect(req.status).toBe("RESCHEDULE_REQUESTED");
        expect(req.studentNote).toBe("Em có lịch thi sáng thứ 4");

        // Không thể phản hồi lần nữa khi đang RESCHEDULE_REQUESTED
        await expectCode(respondInterview(student, iv.id, "CONFIRM", undefined, { now }), "INVALID_TRANSITION");

        // Công ty đổi lịch → quay lại PROPOSED và xóa studentNote
        const moved = await reschedule(company.recruiter, iv.id, { scheduledAt: t2, durationMinutes: 45, location: "Google Meet" }, { now });
        expect(moved.status).toBe("PROPOSED");
        expect(moved.scheduledAt.toISOString()).toBe(t2.toISOString());
        expect(moved.studentNote).toBeNull();

        // SV xác nhận
        const confirmed = await respondInterview(student, iv.id, "CONFIRM", "Em xác nhận tham gia", { now });
        expect(confirmed.status).toBe("CONFIRMED");

        // Kiểm tra danh sách lịch sắp tới
        const studentUpcoming = await listInterviewsForStudent(student, { upcomingOnly: true, clock: { now } });
        const companyUpcoming = await listInterviewsForCompany(company.owner, { upcomingOnly: true, clock: { now } });
        expect(studentUpcoming).toHaveLength(1);
        expect(studentUpcoming[0]!.id).toBe(iv.id);
        expect(companyUpcoming).toHaveLength(1);
        expect(companyUpcoming[0]!.studentId).toBe(student.studentId);

        // Đánh dấu hoàn thành → không còn trong danh sách sắp tới, không thể hủy hay đổi lịch nữa
        const done = await markDone(company.owner, iv.id, { now });
        expect(done.status).toBe("DONE");
        expect(await listInterviewsForStudent(student, { upcomingOnly: true, clock: { now } })).toHaveLength(0);
        expect(await listInterviewsForStudent(student, { upcomingOnly: false, clock: { now } })).toHaveLength(1);
        await expectCode(cancelInterview(company.owner, iv.id, "Lý do", { now }), "INVALID_TRANSITION");
        await expectCode(reschedule(company.owner, iv.id, new Date("2026-06-05T10:00:00Z"), { now }), "INVALID_TRANSITION");
    });

    it("cancelInterview cho phép đề xuất lịch mới cho cùng đơn INTERVIEW", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "GRADING" });
        const app = await makeApplication(challenge.id, student, "GRADED");
        const now = new Date("2026-06-01T08:00:00Z");

        const iv1 = await proposeInterview(company.owner, app.id, { scheduledAt: new Date("2026-06-03T09:00:00Z"), location: "Online" }, { now });
        const cancelled = await cancelInterview(company.owner, iv1.id, "Thay đổi người phỏng vấn", { now });
        expect(cancelled.status).toBe("CANCELLED");

        const [row] = await db.select().from(schema.interviews).where(eq(schema.interviews.id, iv1.id));
        expect(row?.status).toBe("CANCELLED");

        const iv2 = await proposeInterview(company.owner, app.id, { scheduledAt: new Date("2026-06-04T09:00:00Z"), location: "Online 2" }, { now });
        expect(iv2.id).not.toBe(iv1.id);
        expect(iv2.status).toBe("PROPOSED");
    });
});
