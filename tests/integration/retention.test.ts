import { eq } from "drizzle-orm";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { purgeExpired } from "@/modules/application/service";
import type { ApplicationStatus } from "@/modules/common/enums";
import { makeApplication, makeChallenge, makeCompany, makeStudent } from "./factories";
import { resetDatabase } from "./setup";

async function seedApplicationRetentionData(opts: {
    challengeId: string;
    student: Awaited<ReturnType<typeof makeStudent>>;
    status: ApplicationStatus;
    retainConsent: boolean;
    retentionExpiresAt: Date | null;
    withCvCopy?: boolean;
    withMatchScore?: boolean;
}) {
    const storage = getStorage();
    const app = await makeApplication(opts.challengeId, opts.student, opts.status);

    let cvCopyKey: string | null = null;
    let origCvKey: string | null = null;
    if (opts.withCvCopy !== false) {
        origCvKey = `cvs/orig/${app.id}.pdf`;
        cvCopyKey = `cvs/copy/${app.id}.pdf`;
        await storage.put(origCvKey, Buffer.from("%PDF-orig"), "application/pdf");
        await storage.put(cvCopyKey, Buffer.from("%PDF-copy"), "application/pdf");
        await db.insert(schema.studentCvs).values({
            studentId: opts.student.studentId!,
            label: "CV gốc",
            fileKey: origCvKey,
            fileName: "cv-goc.pdf",
            mime: "application/pdf",
            size: 9,
            isDefault: true,
        });
    }

    await db
        .update(schema.applications)
        .set({
            profileSnapshot: { fullName: opts.student.name, gpa: "3.40", headline: "Sinh viên CNTT" },
            cvCopyKey,
            cvCopyName: cvCopyKey ? "cv-copy.pdf" : null,
            retainConsent: opts.retainConsent,
            retentionExpiresAt: opts.retentionExpiresAt,
            purgedAt: null,
        })
        .where(eq(schema.applications.id, app.id));

    if (opts.withMatchScore !== false) {
        await db.insert(schema.matchScores).values({
            challengeId: opts.challengeId,
            studentId: opts.student.studentId!,
            applicationId: app.id,
            kind: "SNAPSHOT",
            fitScore: 76,
            potentialScore: 80,
            components: { required: 80, content: 70, preferred: 50, conditions: 100 },
            explanation: {
                components: [],
                matchedSkills: ["React"],
                missingSkills: ["Docker"],
                actions: ["Thêm dự án Docker"],
                missingData: [],
            },
            algorithmVersion: 1,
            modelVersion: "test-e5",
            inputHash: `hash-${app.id}`,
        });
    }

    return { app, cvCopyKey, origCvKey };
}

describe("purgeExpired — xóa dữ liệu hết hạn lưu theo quy tắc 16", () => {
    it("xóa profileSnapshot, file cvCopyKey trên storage, match_scores, đặt purgedAt và giữ nguyên hồ sơ + CV gốc của sinh viên", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "CLOSED" });
        const student = await makeStudent({ gpa: "3.60" });
        const now = new Date("2026-08-01T00:00:00.000Z");

        const { app, cvCopyKey, origCvKey } = await seedApplicationRetentionData({
            challengeId: challenge.id,
            student,
            status: "NOT_SELECTED",
            retainConsent: false,
            retentionExpiresAt: new Date(now.getTime() - 1000),
        });

        const res = await purgeExpired({ now });
        expect(res).toEqual({ purged: 1 });

        const [afterApp] = await db.select().from(schema.applications).where(eq(schema.applications.id, app.id));
        expect(afterApp!.profileSnapshot).toBeNull();
        expect(afterApp!.cvCopyKey).toBeNull();
        expect(afterApp!.purgedAt).not.toBeNull();

        // File CV bản sao phía doanh nghiệp đã bị xóa khỏi storage
        const storage = getStorage();
        expect(await storage.read(cvCopyKey!)).toBeNull();

        // match_scores gắn với đơn đã bị xóa
        const scores = await db.select().from(schema.matchScores).where(eq(schema.matchScores.applicationId, app.id));
        expect(scores).toHaveLength(0);

        // Hồ sơ gốc và CV gốc của sinh viên còn nguyên vẹn
        const [profile] = await db
            .select()
            .from(schema.studentProfiles)
            .where(eq(schema.studentProfiles.id, student.studentId!));
        expect(profile).toBeDefined();
        expect(profile!.gpa).toBe("3.60");
        expect(profile!.headline).toBe("Sinh viên");
        expect(await storage.read(origCvKey!)).not.toBeNull();

        // Có bản ghi audit_logs
        const audits = await db.select().from(schema.auditLogs);
        expect(audits.length).toBeGreaterThanOrEqual(1);
    });

    it("biên thời gian: retentionExpiresAt == now bị xóa, retentionExpiresAt == now + 1ms được giữ nguyên", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "CLOSED" });
        const now = new Date("2026-08-01T00:00:00.000Z");

        const sExact = await makeStudent();
        const sFuture = await makeStudent();

        const exact = await seedApplicationRetentionData({
            challengeId: challenge.id,
            student: sExact,
            status: "REJECTED",
            retainConsent: false,
            retentionExpiresAt: now,
        });
        const future = await seedApplicationRetentionData({
            challengeId: challenge.id,
            student: sFuture,
            status: "REJECTED",
            retainConsent: false,
            retentionExpiresAt: new Date(now.getTime() + 1),
        });

        const res = await purgeExpired({ now });
        expect(res).toEqual({ purged: 1 });

        const [afterExact] = await db.select().from(schema.applications).where(eq(schema.applications.id, exact.app.id));
        const [afterFuture] = await db.select().from(schema.applications).where(eq(schema.applications.id, future.app.id));

        expect(afterExact!.purgedAt).not.toBeNull();
        expect(afterExact!.profileSnapshot).toBeNull();

        expect(afterFuture!.purgedAt).toBeNull();
        expect(afterFuture!.profileSnapshot).not.toBeNull();
        expect(await getStorage().read(future.cvCopyKey!)).not.toBeNull();
    });

    it("giữ nguyên đơn có retainConsent=true dù đã quá hạn lưu", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "CLOSED" });
        const student = await makeStudent();
        const now = new Date("2026-08-01T00:00:00.000Z");

        const { app, cvCopyKey } = await seedApplicationRetentionData({
            challengeId: challenge.id,
            student,
            status: "NOT_SELECTED",
            retainConsent: true,
            retentionExpiresAt: new Date(now.getTime() - 86_400_000),
        });

        const res = await purgeExpired({ now });
        expect(res).toEqual({ purged: 0 });

        const [after] = await db.select().from(schema.applications).where(eq(schema.applications.id, app.id));
        expect(after!.purgedAt).toBeNull();
        expect(after!.profileSnapshot).not.toBeNull();
        expect(after!.cvCopyKey).toBe(cvCopyKey);
        expect(await getStorage().read(cvCopyKey!)).not.toBeNull();

        const scores = await db.select().from(schema.matchScores).where(eq(schema.matchScores.applicationId, app.id));
        expect(scores).toHaveLength(1);
    });

    it("giữ nguyên đơn có trạng thái SELECTED dù retainConsent=false và quá hạn", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "CLOSED" });
        const student = await makeStudent();
        const now = new Date("2026-08-01T00:00:00.000Z");

        const { app, cvCopyKey } = await seedApplicationRetentionData({
            challengeId: challenge.id,
            student,
            status: "SELECTED",
            retainConsent: false,
            retentionExpiresAt: new Date(now.getTime() - 86_400_000),
        });

        const res = await purgeExpired({ now });
        expect(res).toEqual({ purged: 0 });

        const [after] = await db.select().from(schema.applications).where(eq(schema.applications.id, app.id));
        expect(after!.purgedAt).toBeNull();
        expect(after!.profileSnapshot).not.toBeNull();
        expect(await getStorage().read(cvCopyKey!)).not.toBeNull();
    });

    it("idempotent: gọi purgeExpired nhiều lần trả về purged=0 ở lần sau và không gây lỗi", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "CLOSED" });
        const student = await makeStudent();
        const now = new Date("2026-08-01T00:00:00.000Z");

        await seedApplicationRetentionData({
            challengeId: challenge.id,
            student,
            status: "FORFEITED",
            retainConsent: false,
            retentionExpiresAt: new Date(now.getTime() - 10_000),
        });

        expect(await purgeExpired({ now })).toEqual({ purged: 1 });
        expect(await purgeExpired({ now })).toEqual({ purged: 0 });
    });

    it("xử lý an toàn đơn hết hạn không có cvCopyKey (null) và không xóa đơn có retentionExpiresAt=null", async () => {
        const company = await makeCompany();
        const { challenge } = await makeChallenge({ companyId: company.companyId, createdBy: company.owner.id, status: "CLOSED" });
        const sNoCv = await makeStudent();
        const sNoExpiry = await makeStudent();
        const now = new Date("2026-08-01T00:00:00.000Z");

        const noCv = await seedApplicationRetentionData({
            challengeId: challenge.id,
            student: sNoCv,
            status: "REJECTED",
            retainConsent: false,
            retentionExpiresAt: new Date(now.getTime() - 5000),
            withCvCopy: false,
        });
        const noExpiry = await seedApplicationRetentionData({
            challengeId: challenge.id,
            student: sNoExpiry,
            status: "APPLIED",
            retainConsent: false,
            retentionExpiresAt: null,
        });

        const res = await purgeExpired({ now });
        expect(res).toEqual({ purged: 1 });

        const [a1] = await db.select().from(schema.applications).where(eq(schema.applications.id, noCv.app.id));
        const [a2] = await db.select().from(schema.applications).where(eq(schema.applications.id, noExpiry.app.id));
        expect(a1!.purgedAt).not.toBeNull();
        expect(a1!.profileSnapshot).toBeNull();
        expect(a2!.purgedAt).toBeNull();
        expect(a2!.profileSnapshot).not.toBeNull();
    });

    it("property-based: chỉ xóa đúng tập đơn thỏa hết hạn & !retainConsent & status!=SELECTED, không đụng hồ sơ gốc", async () => {
        const itemArb = fc.record({
            status: fc.constantFrom<ApplicationStatus>("REJECTED", "NOT_SELECTED", "FORFEITED", "WITHDRAWN", "SELECTED"),
            retainConsent: fc.boolean(),
            expired: fc.boolean(),
        });

        await fc.assert(
            fc.asyncProperty(fc.array(itemArb, { minLength: 1, maxLength: 6 }), async (cases) => {
                await resetDatabase();
                const company = await makeCompany();
                const { challenge } = await makeChallenge({
                    companyId: company.companyId,
                    createdBy: company.owner.id,
                    status: "CLOSED",
                });
                const now = new Date("2026-08-01T00:00:00.000Z");

                const seeded: { appId: string; studentId: string; shouldPurge: boolean }[] = [];
                for (const c of cases) {
                    const s = await makeStudent();
                    const { app } = await seedApplicationRetentionData({
                        challengeId: challenge.id,
                        student: s,
                        status: c.status,
                        retainConsent: c.retainConsent,
                        retentionExpiresAt: c.expired ? new Date(now.getTime() - 60_000) : new Date(now.getTime() + 60_000),
                        withCvCopy: false,
                    });
                    seeded.push({
                        appId: app.id,
                        studentId: s.studentId!,
                        shouldPurge: c.expired && !c.retainConsent && c.status !== "SELECTED",
                    });
                }

                const expectedCount = seeded.filter((x) => x.shouldPurge).length;
                const res = await purgeExpired({ now });
                expect(res.purged).toBe(expectedCount);

                for (const item of seeded) {
                    const [row] = await db.select().from(schema.applications).where(eq(schema.applications.id, item.appId));
                    const [profile] = await db
                        .select()
                        .from(schema.studentProfiles)
                        .where(eq(schema.studentProfiles.id, item.studentId));
                    expect(profile).toBeDefined();

                    if (item.shouldPurge) {
                        expect(row!.purgedAt).not.toBeNull();
                        expect(row!.profileSnapshot).toBeNull();
                    } else {
                        expect(row!.purgedAt).toBeNull();
                        expect(row!.profileSnapshot).not.toBeNull();
                    }
                }
            }),
            { numRuns: 6 },
        );
    });
});
