import { eq } from "drizzle-orm";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/lib/db";
import { getSlotsLeft, shortlist, withdraw } from "@/modules/application/service";
import { AppError, type ErrorCode } from "@/modules/common/errors";
import { holdsSlot } from "@/modules/common/state-machine";
import { makeApplication, makeChallenge, makeCompany, makeSchoolStaff, makeStudent } from "./factories";
import { resetDatabase } from "./setup";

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

async function countHoldingSlots(challengeId: string): Promise<number> {
    const rows = await db
        .select({ shortlistedAt: schema.applications.shortlistedAt, status: schema.applications.status })
        .from(schema.applications)
        .where(eq(schema.applications.challengeId, challengeId));
    return rows.filter((r) => holdsSlot(r)).length;
}

describe("shortlist — hạn mức suất và tính nguyên tử (all-or-nothing)", () => {
    it("candidateSlots=3 và 5 đơn APPLIED: chọn 4 đơn bị QUOTA_EXCEEDED và không thay đổi bất kỳ đơn nào", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "SCREENING",
            slots: 3,
        });
        const students = await Promise.all(Array.from({ length: 5 }, () => makeStudent()));
        const apps = await Promise.all(students.map((s) => makeApplication(challenge.id, s, "APPLIED")));

        await expectAppError(
            shortlist(company.owner, challenge.id, apps.slice(0, 4).map((a) => a.id)),
            "QUOTA_EXCEEDED",
        );

        const rows = await db.select().from(schema.applications).where(eq(schema.applications.challengeId, challenge.id));
        expect(rows.every((r) => r.status === "APPLIED" && r.shortlistedAt === null)).toBe(true);
        expect(await getSlotsLeft(challenge.id)).toBe(3);
    });

    it("chọn 2 đơn thành công (còn 1 suất), sau đó chọn thêm 2 đơn bị QUOTA_EXCEEDED và giữ nguyên 2 đơn đầu", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            slots: 3,
        });
        const students = await Promise.all(Array.from({ length: 4 }, () => makeStudent()));
        const apps = await Promise.all(students.map((s) => makeApplication(challenge.id, s, "APPLIED")));

        const res = await shortlist(company.recruiter, challenge.id, [apps[0]!.id, apps[1]!.id]);
        expect(res).toEqual({ shortlisted: 2, slotsLeft: 1 });
        expect(await getSlotsLeft(challenge.id)).toBe(1);

        // Kiểm tra DB: lịch sử, audit_logs, thông báo sinh viên
        const history = await db
            .select()
            .from(schema.applicationStatusHistory)
            .where(eq(schema.applicationStatusHistory.applicationId, apps[0]!.id));
        expect(history.some((h) => h.fromStatus === "APPLIED" && h.toStatus === "SHORTLISTED")).toBe(true);

        const audits = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.actorId, company.recruiter.id));
        expect(audits.length).toBeGreaterThanOrEqual(1);

        const notifs = await db.select().from(schema.notifications).where(eq(schema.notifications.userId, students[0]!.id));
        expect(notifs.length).toBeGreaterThanOrEqual(1);

        // Chọn tiếp 2 đơn vượt suất còn lại (1)
        await expectAppError(shortlist(company.recruiter, challenge.id, [apps[2]!.id, apps[3]!.id]), "QUOTA_EXCEEDED");
        expect(await countHoldingSlots(challenge.id)).toBe(2);
        expect(await getSlotsLeft(challenge.id)).toBe(1);
    });

    it("đơn đã SHORTLISTED nằm trong lô gây INVALID_TRANSITION và rollback toàn bộ lô", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "SCREENING",
            slots: 5,
        });
        const s1 = await makeStudent();
        const s2 = await makeStudent();
        const aApplied = await makeApplication(challenge.id, s1, "APPLIED");
        const aAlreadyShortlisted = await makeApplication(challenge.id, s2, "SHORTLISTED");

        await expectAppError(
            shortlist(company.owner, challenge.id, [aApplied.id, aAlreadyShortlisted.id]),
            "INVALID_TRANSITION",
        );

        const [after] = await db.select().from(schema.applications).where(eq(schema.applications.id, aApplied.id));
        expect(after!.status).toBe("APPLIED");
        expect(after!.shortlistedAt).toBeNull();
        expect(await countHoldingSlots(challenge.id)).toBe(1);
    });

    it("chặn shortlist khi bài toán không ở trạng thái OPEN hoặc SCREENING (INVALID_TRANSITION)", async () => {
        const company = await makeCompany();
        for (const st of ["IN_PROGRESS", "GRADING", "CLOSED"] as const) {
            const { challenge } = await makeChallenge({
                companyId: company.companyId,
                createdBy: company.owner.id,
                status: st,
                slots: 3,
            });
            const s = await makeStudent();
            const a = await makeApplication(challenge.id, s, "APPLIED");
            await expectAppError(shortlist(company.owner, challenge.id, [a.id]), "INVALID_TRANSITION");
        }
    });

    it("rút đơn đang SHORTLISTED trả lại suất giúp chọn thêm đơn APPLIED mới", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "SCREENING",
            slots: 2,
        });
        const s1 = await makeStudent();
        const s2 = await makeStudent();
        const s3 = await makeStudent();
        const a1 = await makeApplication(challenge.id, s1, "APPLIED");
        const a2 = await makeApplication(challenge.id, s2, "APPLIED");
        const a3 = await makeApplication(challenge.id, s3, "APPLIED");

        await shortlist(company.owner, challenge.id, [a1.id, a2.id]);
        expect(await getSlotsLeft(challenge.id)).toBe(0);
        await expectAppError(shortlist(company.owner, challenge.id, [a3.id]), "QUOTA_EXCEEDED");

        await withdraw(s1, a1.id);
        expect(await getSlotsLeft(challenge.id)).toBe(1);

        const res = await shortlist(company.owner, challenge.id, [a3.id]);
        expect(res).toEqual({ shortlisted: 1, slotsLeft: 0 });
        expect(await countHoldingSlots(challenge.id)).toBe(2);
    });
});

describe("shortlist — phân quyền và chống IDOR", () => {
    it("chỉ OWNER và RECRUITER được shortlist; REVIEWER, STUDENT, SCHOOL bị FORBIDDEN; công ty khác bị NOT_FOUND", async () => {
        const company1 = await makeCompany();
        const company2 = await makeCompany();
        const schoolStaff = await makeSchoolStaff();
        const student = await makeStudent();
        const { challenge } = await makeChallenge({
            companyId: company1.companyId,
            createdBy: company1.owner.id,
            status: "SCREENING",
            slots: 3,
        });
        const app = await makeApplication(challenge.id, student, "APPLIED");

        await expectAppError(shortlist(company1.reviewer, challenge.id, [app.id]), "FORBIDDEN");
        await expectAppError(shortlist(student, challenge.id, [app.id]), "FORBIDDEN");
        await expectAppError(shortlist(schoolStaff, challenge.id, [app.id]), "FORBIDDEN");
        await expectAppError(shortlist(company2.owner, challenge.id, [app.id]), "NOT_FOUND");
    });
});

describe("shortlist — kiểm thử đồng thời (concurrency) và bất biến property-based", () => {
    it("10 lần gọi shortlist đồng thời mỗi lần chọn 1-2 đơn không bao giờ vượt quá 3 suất", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "SCREENING",
            slots: 3,
        });
        const students = await Promise.all(Array.from({ length: 15 }, () => makeStudent()));
        const apps = await Promise.all(students.map((s) => makeApplication(challenge.id, s, "APPLIED")));

        // 10 lô rời nhau, xen kẽ 1 hoặc 2 đơn (tổng 15 đơn)
        const batches: string[][] = [
            [apps[0]!.id, apps[1]!.id],
            [apps[2]!.id],
            [apps[3]!.id, apps[4]!.id],
            [apps[5]!.id],
            [apps[6]!.id, apps[7]!.id],
            [apps[8]!.id],
            [apps[9]!.id, apps[10]!.id],
            [apps[11]!.id],
            [apps[12]!.id, apps[13]!.id],
            [apps[14]!.id],
        ];

        const results = await Promise.allSettled(
            batches.map((ids, idx) => shortlist(idx % 2 === 0 ? company.owner : company.recruiter, challenge.id, ids)),
        );

        const holding = await countHoldingSlots(challenge.id);
        expect(holding).toBeLessThanOrEqual(3);
        expect(holding).toBeGreaterThanOrEqual(1);
        expect(await getSlotsLeft(challenge.id)).toBe(3 - holding);

        // Mọi lời gọi thất bại phải là QUOTA_EXCEEDED
        for (const r of results) {
            if (r.status === "rejected") {
                expect(r.reason).toBeInstanceOf(AppError);
                expect((r.reason as AppError).code).toBe("QUOTA_EXCEEDED");
            }
        }
    });

    it("nhiều request đồng thời chọn cùng một đơn chỉ thành công đúng 1 lần", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "SCREENING",
            slots: 3,
        });
        const s = await makeStudent();
        const a = await makeApplication(challenge.id, s, "APPLIED");

        const results = await Promise.allSettled(
            Array.from({ length: 5 }, () => shortlist(company.owner, challenge.id, [a.id])),
        );

        const ok = results.filter((r) => r.status === "fulfilled");
        expect(ok).toHaveLength(1);
        expect(await countHoldingSlots(challenge.id)).toBe(1);
    });

    it("property-based: với slots và chuỗi yêu cầu shortlist/withdraw ngẫu nhiên, tổng holdsSlot không bao giờ vượt candidateSlots", async () => {
        const opArb = fc.oneof(
            fc.record({
                kind: fc.constant("shortlist" as const),
                indices: fc.uniqueArray(fc.integer({ min: 0, max: 5 }), { minLength: 1, maxLength: 3 }),
            }),
            fc.record({
                kind: fc.constant("withdraw" as const),
                index: fc.integer({ min: 0, max: 5 }),
            }),
        );

        await fc.assert(
            fc.asyncProperty(
                fc.integer({ min: 1, max: 4 }),
                fc.array(opArb, { minLength: 3, maxLength: 8 }),
                async (slots, ops) => {
                    await resetDatabase();
                    const company = await makeCompany();
                    const { challenge } = await makeChallenge({
                        companyId: company.companyId,
                        createdBy: company.owner.id,
                        status: "SCREENING",
                        slots,
                    });
                    const students = await Promise.all(Array.from({ length: 6 }, () => makeStudent()));
                    const apps = await Promise.all(students.map((s) => makeApplication(challenge.id, s, "APPLIED")));

                    for (const op of ops) {
                        if (op.kind === "shortlist") {
                            const ids = op.indices.map((i) => apps[i]!.id);
                            await shortlist(company.owner, challenge.id, ids).catch((err) => {
                                expect(err).toBeInstanceOf(AppError);
                                expect(["QUOTA_EXCEEDED", "INVALID_TRANSITION"]).toContain((err as AppError).code);
                            });
                        } else {
                            await withdraw(students[op.index]!, apps[op.index]!.id).catch((err) => {
                                expect(err).toBeInstanceOf(AppError);
                                expect((err as AppError).code).toBe("INVALID_TRANSITION");
                            });
                        }

                        const holding = await countHoldingSlots(challenge.id);
                        expect(holding).toBeLessThanOrEqual(slots);
                        expect(await getSlotsLeft(challenge.id)).toBe(slots - holding);
                    }
                },
            ),
            { numRuns: 8 },
        );
    });
});
