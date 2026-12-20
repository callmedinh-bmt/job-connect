import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { newId } from "@/lib/ids";
import { companyDashboard, schoolDashboard, studentDashboard } from "@/modules/report/dashboards";
import { companyReport, schoolReport } from "@/modules/report/queries";
import { makeApplication, makeChallenge, makeCompany, makeSchool, makeSchoolStaff, makeSkills, makeStudent } from "./factories";
import { expectCode } from "./factories-challenge";

const DAY = 86_400_000;

describe("dashboards & reports", () => {
    it("kiểm tra quyền truy cập dashboard và report theo vai trò", async () => {
        const company = await makeCompany();
        const student = await makeStudent();
        const school = await makeSchoolStaff();

        await expectCode(studentDashboard(company.owner), "FORBIDDEN");
        await expectCode(studentDashboard(school), "FORBIDDEN");
        await expectCode(companyDashboard(student), "FORBIDDEN");
        await expectCode(companyDashboard(school), "FORBIDDEN");
        await expectCode(schoolDashboard(student), "FORBIDDEN");
        await expectCode(schoolDashboard(company.owner), "FORBIDDEN");
        await expectCode(companyReport(student), "FORBIDDEN");
        await expectCode(schoolReport(company.owner), "FORBIDDEN");
    });

    it("studentDashboard trả đúng số liệu thật từ PostgreSQL", async () => {
        const now = new Date("2026-06-15T10:00:00Z");
        const { faculty, major } = await makeSchool();
        const [react, ts, docker, k8s] = await makeSkills(["React", "TypeScript", "Docker", "Kubernetes"]);
        const company = await makeCompany();
        const student = await makeStudent({ facultyId: faculty.id, majorId: major.id, skillIds: [react!.id] });

        const { challenge: ch1 } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "IN_PROGRESS",
            skillIds: [react!.id, docker!.id],
            submitDeadline: new Date(now.getTime() + 2 * DAY),
        });
        const { challenge: ch2 } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "CLOSED",
            skillIds: [ts!.id, docker!.id, k8s!.id],
        });

        const app1 = await makeApplication(ch1.id, student, "SHORTLISTED");
        const app2 = await makeApplication(ch2.id, student, "SELECTED");

        // Đặt appliedAt để kiểm tra so sánh kỳ hiện tại vs kỳ trước 30 ngày
        await db.update(schema.applications).set({ appliedAt: new Date(now.getTime() - 5 * DAY) }).where(eq(schema.applications.id, app1.id));
        await db.update(schema.applications).set({ appliedAt: new Date(now.getTime() - 40 * DAY) }).where(eq(schema.applications.id, app2.id));

        // Bookmark ch2 và thêm lịch sử trạng thái + kết quả đã công bố + lịch phỏng vấn
        await db.insert(schema.bookmarks).values({ userId: student.id, challengeId: ch2.id });
        await db.insert(schema.applicationStatusHistory).values({
            id: newId(),
            applicationId: app1.id,
            fromStatus: "APPLIED",
            toStatus: "SHORTLISTED",
            actorId: company.owner.id,
        });
        await db.insert(schema.results).values({
            id: newId(),
            applicationId: app2.id,
            challengeId: ch2.id,
            total: "8.50",
            rank: 1,
            breakdown: [
                { criterionId: newId(), name: "Mã nguồn", weight: 50, category: "Kỹ thuật", avg: 9 },
                { criterionId: newId(), name: "Báo cáo", weight: 50, category: "Trình bày", avg: 8 },
            ],
            publishedAt: new Date(now.getTime() - 3 * DAY),
        });
        await db.insert(schema.interviews).values({
            id: newId(),
            applicationId: app1.id,
            scheduledAt: new Date(now.getTime() + 3 * DAY),
            durationMinutes: 30,
            location: "Google Meet",
            status: "CONFIRMED",
        });

        const dash = await studentDashboard(student, { now });

        expect(dash.profile.verified).toBe(true);
        expect(dash.profile.completeness).toBeGreaterThan(0);
        expect(dash.profile.missing.length).toBeGreaterThan(0);
        expect(dash.applications.total).toBe(2);
        expect(dash.applications.byStatus.SHORTLISTED).toBe(1);
        expect(dash.applications.byStatus.SELECTED).toBe(1);
        expect(dash.applications.current30d).toBe(1);
        expect(dash.applications.previous30d).toBe(1);
        expect(dash.publishedResults.current30d).toBe(1);
        expect(dash.nearestDeadlines).toHaveLength(1);
        expect(dash.nearestDeadlines[0]!.challengeId).toBe(ch1.id);
        expect(dash.missingSkills[0]!.skillId).toBe(docker!.id);
        expect(dash.missingSkills[0]!.demandCount).toBe(2);
        expect(dash.scoresByCategory).toEqual([
            { category: "Kỹ thuật", avgScore: 9, count: 1 },
            { category: "Trình bày", avgScore: 8, count: 1 },
        ]);
        expect(dash.upcomingInterviews).toHaveLength(1);
        expect(dash.recentActivity).toHaveLength(1);
        expect(Array.isArray(dash.recommendations)).toBe(true);
    });

    it("companyDashboard và companyReport tính đúng phễu, kỳ trước, hạn công bố và phân bố điểm", async () => {
        const now = new Date("2026-06-15T10:00:00Z");
        const company = await makeCompany();
        const s1 = await makeStudent();
        const s2 = await makeStudent();
        const s3 = await makeStudent();

        const { challenge: chGrading } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
            resultsDueAt: new Date(now.getTime() - 2 * DAY), // quá hạn 2 ngày
        });
        const { challenge: chClosed } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "CLOSED",
        });

        const a1 = await makeApplication(chGrading.id, s1, "SUBMITTED");
        const a2 = await makeApplication(chClosed.id, s2, "SELECTED");
        const a3 = await makeApplication(chClosed.id, s3, "NOT_SELECTED");

        await db.update(schema.applications).set({ appliedAt: new Date(now.getTime() - 5 * DAY) }).where(eq(schema.applications.id, a1.id));
        await db
            .update(schema.applications)
            .set({ appliedAt: new Date(now.getTime() - 10 * DAY), decidedAt: new Date(now.getTime() - 2 * DAY) })
            .where(eq(schema.applications.id, a2.id));
        await db
            .update(schema.applications)
            .set({ appliedAt: new Date(now.getTime() - 40 * DAY), decidedAt: new Date(now.getTime() - 35 * DAY) })
            .where(eq(schema.applications.id, a3.id));

        await db.insert(schema.results).values([
            { id: newId(), applicationId: a2.id, challengeId: chClosed.id, total: "8.50", rank: 1, publishedAt: now },
            { id: newId(), applicationId: a3.id, challengeId: chClosed.id, total: "5.50", rank: 2, publishedAt: now },
        ]);

        const dash = await companyDashboard(company.owner, { clock: { now } });
        expect(dash.funnel.applied).toBe(3);
        expect(dash.funnel.shortlisted).toBe(3);
        expect(dash.funnel.submitted).toBe(3);
        expect(dash.funnel.graded).toBe(2);
        expect(dash.funnel.selected).toBe(1);
        expect(dash.funnel.current30d.applied).toBe(2);
        expect(dash.funnel.previous30d.applied).toBe(1);
        expect(dash.dailyApplications).toHaveLength(30);
        expect(dash.pendingGrading.totalCount).toBe(1);
        expect(dash.resultDeadlines).toHaveLength(1);
        expect(dash.resultDeadlines[0]!.overdue).toBe(true);
        expect(dash.resultDeadlines[0]!.warning).toBe(true);
        expect(dash.challengeComparison).toHaveLength(2);
        expect(dash.actionItems.some((a) => a.kind === "PUBLISH_RESULTS" && a.urgent)).toBe(true);

        const rep = await companyReport(
            company.owner,
            { from: new Date(now.getTime() - 60 * DAY), to: now },
            { now },
        );
        expect(rep.hiringTime.sampleSize).toBe(1);
        expect(rep.hiringTime.avgDays).toBe(8);
        expect(rep.stageConversion.applied).toBe(3);
        expect(rep.stageConversion.selected).toBe(1);
        expect(rep.totalGraded).toBe(2);
        expect(rep.scoreDistribution.find((b) => b.range === "8-10")?.count).toBe(1);
        expect(rep.scoreDistribution.find((b) => b.range === "4-6")?.count).toBe(1);
    });

    it("schoolDashboard và schoolReport tổng hợp đúng hàng chờ, khoa, trễ hạn, xu hướng 6 tháng và lọc học kỳ", async () => {
        const now = new Date("2026-06-15T10:00:00Z");
        const { faculty, major } = await makeSchool();
        const [react] = await makeSkills(["React"]);
        const school = await makeSchoolStaff();
        const verifiedCo = await makeCompany({ verified: true });
        await makeCompany({ verified: false }); // 1 doanh nghiệp chờ duyệt

        const student = await makeStudent({ facultyId: faculty.id, majorId: major.id });
        const { challenge: chPending } = await makeChallenge({
            companyId: verifiedCo.companyId,
            createdBy: verifiedCo.owner.id,
            status: "PENDING_REVIEW",
            skillIds: [react!.id],
        });
        const { challenge: chOverdue } = await makeChallenge({
            companyId: verifiedCo.companyId,
            createdBy: verifiedCo.owner.id,
            status: "GRADING",
            resultsDueAt: new Date(now.getTime() - 3 * DAY),
            skillIds: [react!.id],
        });

        const app = await makeApplication(chOverdue.id, student, "SELECTED");
        await db.update(schema.applications).set({ appliedAt: new Date("2026-06-05T10:00:00Z") }).where(eq(schema.applications.id, app.id));
        await db.insert(schema.results).values({ id: newId(), applicationId: app.id, challengeId: chOverdue.id, total: "9.00", rank: 1, publishedAt: now });
        await db.insert(schema.violationReports).values({ id: newId(), reporterId: student.id, challengeId: chPending.id, reason: "Mô tả chưa rõ" });

        const dash = await schoolDashboard(school, { now });
        expect(dash.kpis.pendingReviews.challenges).toBe(1);
        expect(dash.kpis.pendingReviews.companies).toBe(1);
        expect(dash.kpis.pendingReviews.reports).toBe(1);
        expect(dash.overdueResults).toHaveLength(1);
        expect(dash.overdueResults[0]!.companyId).toBe(verifiedCo.companyId);
        expect(dash.monthlyTrends).toHaveLength(6);
        expect(dash.studentsByFaculty.some((f) => f.facultyId === faculty.id && f.participatingStudents === 1)).toBe(true);
        expect(dash.topDemandedSkills[0]!.skillId).toBe(react!.id);
        expect(dash.kpis.selectionRate.selected).toBe(1);
        expect(dash.kpis.selectionRate.rate).toBe(100);

        const repTerm2 = await schoolReport(school, { term: "2026-2", facultyId: faculty.id });
        expect(repTerm2.overview.applicationsCount).toBe(1);
        expect(repTerm2.overview.selectedCount).toBe(1);
        expect(repTerm2.byFaculty).toHaveLength(1);
        expect(repTerm2.byMajor).toHaveLength(1);
        expect(repTerm2.byCompany).toHaveLength(1);

        const repTerm1 = await schoolReport(school, { term: "2026-1", facultyId: faculty.id });
        expect(repTerm1.overview.applicationsCount).toBe(0);
    });
});
