import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/lib/db";
import { AppError } from "@/modules/common/errors";
import {
    assignGraders,
    finishAssignment,
    publishResults,
    saveScores,
    selectCandidates,
    submitAppeal,
} from "@/modules/grading/service";
import { makeApplication, makeChallenge, makeCompany, makeStudent, makeSubmission } from "./factories";

async function setupGradedChallenge(positions: number, count: number) {
    const company = await makeCompany();
    const { challenge, criteria } = await makeChallenge({
        companyId: company.companyId,
        createdBy: company.owner.id,
        status: "GRADING",
        slots: Math.max(count, positions, 5),
        positions,
    });

    const items: { student: Awaited<ReturnType<typeof makeStudent>>; app: Awaited<ReturnType<typeof makeApplication>> }[] = [];
    for (let i = 0; i < count; i++) {
        const student = await makeStudent();
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);
        items.push({ student, app });
    }

    await assignGraders(company.owner, challenge.id, [company.reviewer.id]);
    for (let i = 0; i < items.length; i++) {
        await saveScores(company.reviewer, items[i]!.app.id, {
            entries: criteria.map((c) => ({ criterionId: c.id, score: 8, comment: "Đạt" })),
        });
        await finishAssignment(company.reviewer, items[i]!.app.id);
    }

    return { company, challenge, criteria, items };
}

describe("selectCandidates — xử lý đồng thời và khóa hạn mức positions", () => {
    it("hai lệnh selectCandidates đồng thời với positions=1: đúng 1 thành công, 1 bị QUOTA_EXCEEDED", async () => {
        const { company, challenge, items } = await setupGradedChallenge(1, 2);

        const settled = await Promise.allSettled([
            selectCandidates(company.owner, challenge.id, [items[0]!.app.id]),
            selectCandidates(company.recruiter, challenge.id, [items[1]!.app.id]),
        ]);

        const fulfilled = settled.filter((r) => r.status === "fulfilled");
        const rejected = settled.filter((r): r is PromiseRejectedResult => r.status === "rejected");

        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expect(rejected[0]!.reason).toBeInstanceOf(AppError);
        expect((rejected[0]!.reason as AppError).code).toBe("QUOTA_EXCEEDED");

        const selectedRows = await db
            .select()
            .from(schema.applications)
            .where(and(eq(schema.applications.challengeId, challenge.id), eq(schema.applications.status, "SELECTED")));
        expect(selectedRows).toHaveLength(1);
    });

    it("5 lệnh selectCandidates đồng thời với positions=2: không bao giờ vượt 2 người trúng tuyển", async () => {
        const { company, challenge, items } = await setupGradedChallenge(2, 5);

        const settled = await Promise.allSettled(
            items.map((item, idx) =>
                selectCandidates(idx % 2 === 0 ? company.owner : company.recruiter, challenge.id, [item.app.id]),
            ),
        );

        const fulfilled = settled.filter((r) => r.status === "fulfilled");
        const rejected = settled.filter((r): r is PromiseRejectedResult => r.status === "rejected");

        expect(fulfilled).toHaveLength(2);
        expect(rejected).toHaveLength(3);
        for (const r of rejected) {
            expect(r.reason).toBeInstanceOf(AppError);
            expect((r.reason as AppError).code).toBe("QUOTA_EXCEEDED");
        }

        const selectedRows = await db
            .select()
            .from(schema.applications)
            .where(and(eq(schema.applications.challengeId, challenge.id), eq(schema.applications.status, "SELECTED")));
        expect(selectedRows).toHaveLength(2);
    });

    it("hai lệnh chọn theo lô đồng thời (mỗi lô 2 người) với positions=2: đúng 1 lô thành công, lô kia rollback hoàn toàn", async () => {
        const { company, challenge, items } = await setupGradedChallenge(2, 4);

        const settled = await Promise.allSettled([
            selectCandidates(company.owner, challenge.id, [items[0]!.app.id, items[1]!.app.id]),
            selectCandidates(company.recruiter, challenge.id, [items[2]!.app.id, items[3]!.app.id]),
        ]);

        const fulfilled = settled.filter((r) => r.status === "fulfilled");
        const rejected = settled.filter((r): r is PromiseRejectedResult => r.status === "rejected");

        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expect(rejected[0]!.reason).toBeInstanceOf(AppError);
        expect((rejected[0]!.reason as AppError).code).toBe("QUOTA_EXCEEDED");

        const selectedRows = await db
            .select()
            .from(schema.applications)
            .where(and(eq(schema.applications.challengeId, challenge.id), eq(schema.applications.status, "SELECTED")));
        expect(selectedRows).toHaveLength(2);
    });
});

describe("publishResults — công bố đồng thời", () => {
    it("hai lệnh publishResults đồng thời: đúng một thành công, lệnh còn lại INVALID_TRANSITION, không trùng thông báo", async () => {
        const { company, challenge, items } = await setupGradedChallenge(1, 3);
        const now = new Date("2026-07-15T10:00:00.000Z");

        const settled = await Promise.allSettled([
            publishResults(company.owner, challenge.id, {}, { now }),
            publishResults(company.recruiter, challenge.id, {}, { now }),
        ]);

        const fulfilled = settled.filter((r) => r.status === "fulfilled");
        const rejected = settled.filter((r): r is PromiseRejectedResult => r.status === "rejected");

        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expect(rejected[0]!.reason).toBeInstanceOf(AppError);
        expect((rejected[0]!.reason as AppError).code).toBe("INVALID_TRANSITION");

        const [ch] = await db.select().from(schema.challenges).where(eq(schema.challenges.id, challenge.id));
        expect(ch!.status).toBe("CLOSED");
        expect(ch!.resultsPublishedAt).not.toBeNull();

        for (const item of items) {
            const notifs = await db
                .select()
                .from(schema.notifications)
                .where(and(eq(schema.notifications.userId, item.student.id), eq(schema.notifications.type, "RESULT_PUBLISHED")));
            expect(notifs).toHaveLength(1);
        }
    });
});

describe("assignGraders, finishAssignment và submitAppeal — an toàn đồng thời", () => {
    it("hai lệnh assignGraders đồng thời trùng grader không lỗi unique và tạo đúng số phân công", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
        });
        const student = await makeStudent();
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);

        await Promise.all([
            assignGraders(company.owner, challenge.id, [company.reviewer.id, company.reviewer2.id]),
            assignGraders(company.recruiter, challenge.id, [company.reviewer2.id, company.owner.id]),
        ]);

        const rows = await db
            .select()
            .from(schema.gradingAssignments)
            .where(eq(schema.gradingAssignments.applicationId, app.id));
        expect(rows).toHaveLength(3);
    });

    it("hai người chấm finishAssignment đồng thời: không deadlock, đơn chuyển GRADED với gradersCount=2", async () => {
        const company = await makeCompany();
        const { challenge, criteria } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "GRADING",
        });
        const student = await makeStudent();
        const app = await makeApplication(challenge.id, student, "SUBMITTED");
        await makeSubmission(app.id, 1);

        await assignGraders(company.owner, challenge.id, [company.reviewer.id, company.reviewer2.id]);
        await saveScores(company.reviewer, app.id, {
            entries: criteria.map((c) => ({ criterionId: c.id, score: 8, comment: "Tốt" })),
        });
        await saveScores(company.reviewer2, app.id, {
            entries: criteria.map((c) => ({ criterionId: c.id, score: 9, comment: "Rất tốt" })),
        });

        await Promise.all([
            finishAssignment(company.reviewer, app.id),
            finishAssignment(company.reviewer2, app.id),
        ]);

        const [updatedApp] = await db.select().from(schema.applications).where(eq(schema.applications.id, app.id));
        expect(updatedApp!.status).toBe("GRADED");

        const [res] = await db.select().from(schema.results).where(eq(schema.results.applicationId, app.id));
        expect(res).toBeDefined();
        expect(res!.gradersCount).toBe(2);
        expect(Number(res!.total)).toBe(8.5);
    });

    it("hai lệnh submitAppeal đồng thời cho cùng một đơn: đúng 1 thành công, 1 bị CONFLICT", async () => {
        const { company, challenge, items } = await setupGradedChallenge(1, 1);
        const publishAt = new Date("2026-07-15T10:00:00.000Z");
        await publishResults(company.owner, challenge.id, {}, { now: publishAt });

        const appealTime = new Date(publishAt.getTime() + 86_400_000);
        const settled = await Promise.allSettled([
            submitAppeal(items[0]!.student, items[0]!.app.id, "Phúc tra lần 1", { now: appealTime }),
            submitAppeal(items[0]!.student, items[0]!.app.id, "Phúc tra lần 2", { now: appealTime }),
        ]);

        const fulfilled = settled.filter((r) => r.status === "fulfilled");
        const rejected = settled.filter((r): r is PromiseRejectedResult => r.status === "rejected");

        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expect(rejected[0]!.reason).toBeInstanceOf(AppError);
        expect((rejected[0]!.reason as AppError).code).toBe("CONFLICT");

        const appeals = await db
            .select()
            .from(schema.appeals)
            .where(eq(schema.appeals.applicationId, items[0]!.app.id));
        expect(appeals).toHaveLength(1);
    });
});
