import { and, asc, eq } from "drizzle-orm";
import { expect } from "vitest";
import { db, pool, schema } from "@/lib/db";
import { newId } from "@/lib/ids";
import type { Actor } from "@/lib/session";
import type { ChallengeDraftInput } from "@/modules/challenge/dto";
import { AppError, type ErrorCode } from "@/modules/common/errors";

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

/** Bản nháp đủ điều kiện gửi duyệt; mốc thời gian đều nằm trong tương lai so với `base`. */
export function fullDraft(skillIds: string[], over: Partial<ChallengeDraftInput> = {}, base = Date.now()): ChallengeDraftInput {
    return {
        title: "Bài toán tối ưu truy vấn",
        summary: "Tóm tắt bài toán",
        field: "Công nghệ thông tin",
        position: "Backend",
        workMode: "REMOTE",
        location: "Hà Nội",
        context: "Bối cảnh",
        problem: "Tối ưu truy vấn chậm",
        requirements: "Biết SQL",
        deliverables: "Mã nguồn và báo cáo",
        benefitType: "Trợ cấp",
        benefitMin: 1_000_000,
        benefitMax: 3_000_000,
        benefitsText: "Hỗ trợ",
        ipOwnership: "STUDENT",
        ipTermsText: "",
        estimatedHours: 10,
        candidateSlots: 5,
        positions: 2,
        opensAt: new Date(base + DAY),
        applyDeadline: new Date(base + 3 * DAY),
        workStartsAt: new Date(base + 4 * DAY),
        submitDeadline: new Date(base + 14 * DAY),
        gpaFilterEnabled: false,
        minGpa: null,
        targetYears: [3],
        targetMajorIds: [],
        hoursPerWeek: 10,
        skills: [
            { skillId: skillIds[0]!, kind: "REQUIRED", level: 3 },
            { skillId: skillIds[1]!, kind: "PREFERRED", level: 2 },
        ],
        criteria: [
            { name: "Chất lượng mã", description: "", category: "Chung", weight: 40 },
            { name: "Đúng yêu cầu", description: "", category: "Chung", weight: 30 },
            { name: "Kiến trúc", description: "", category: "Chung", weight: 20 },
            { name: "Báo cáo", description: "", category: "Chung", weight: 10 },
        ],
        ...over,
    };
}

/** Kỳ vọng promise bị từ chối bằng AppError với một trong các mã cho trước. */
export async function expectCode(promise: Promise<unknown>, ...codes: ErrorCode[]): Promise<AppError> {
    const err = await promise.then(() => null, (e: unknown) => e);
    expect(err, "phải ném AppError").toBeInstanceOf(AppError);
    expect(codes).toContain((err as AppError).code);
    return err as AppError;
}

export async function getChallenge(id: string) {
    const [row] = await db.select().from(schema.challenges).where(eq(schema.challenges.id, id));
    return row!;
}

export const criteriaOf = (challengeId: string) =>
    db.select().from(schema.challengeCriteria).where(eq(schema.challengeCriteria.challengeId, challengeId)).orderBy(asc(schema.challengeCriteria.position));

export const skillsOf = (challengeId: string) =>
    db.select().from(schema.challengeSkills).where(eq(schema.challengeSkills.challengeId, challengeId));

export const auditOf = (entityId: string) =>
    db.select().from(schema.auditLogs).where(eq(schema.auditLogs.entityId, entityId));

export const reviewsOf = (challengeId: string) =>
    db.select().from(schema.challengeReviews).where(eq(schema.challengeReviews.challengeId, challengeId));

export const snapshotsOf = (challengeId: string) =>
    db.select().from(schema.challengeSnapshots).where(eq(schema.challengeSnapshots.challengeId, challengeId));

export const notificationsOf = (userId: string) =>
    db.select().from(schema.notifications).where(eq(schema.notifications.userId, userId));

export const historyOf = (applicationId: string) =>
    db.select().from(schema.applicationStatusHistory).where(eq(schema.applicationStatusHistory.applicationId, applicationId));

export async function getApplication(id: string) {
    const [row] = await db.select().from(schema.applications).where(eq(schema.applications.id, id));
    return row!;
}

export const bookmarkRows = (userId: string, challengeId: string) =>
    db.select().from(schema.bookmarks).where(and(eq(schema.bookmarks.userId, userId), eq(schema.bookmarks.challengeId, challengeId)));

export const questionsOf = (challengeId: string) =>
    db.select().from(schema.challengeQuestions).where(eq(schema.challengeQuestions.challengeId, challengeId));

let orphanSeq = 0;
/** Tài khoản COMPANY chưa là thành viên của bất kỳ công ty nào. */
export async function makeUnassignedCompanyUser(): Promise<Actor> {
    const i = ++orphanSeq;
    const [u] = await db.insert(schema.users).values({
        id: newId(),
        name: `Company Orphan ${i}`,
        email: `orphan-company-${i}@test.local`,
        emailVerified: true,
        role: "COMPANY",
    }).returning();
    return { id: u!.id, name: u!.name, email: u!.email, role: "COMPANY", memberships: [], studentId: null };
}

/** Cài trigger ép mọi INSERT vào notifications lỗi, để kiểm tra rollback giữa transaction. Luôn gọi remove() trong finally. */
export async function installNotificationFailure(): Promise<() => Promise<void>> {
    await pool.query(`
        CREATE OR REPLACE FUNCTION test_fail_notification() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'test: ép lỗi giữa transaction'; END;
        $$ LANGUAGE plpgsql;
        DROP TRIGGER IF EXISTS test_fail_notification_trg ON notifications;
        CREATE TRIGGER test_fail_notification_trg BEFORE INSERT ON notifications
            FOR EACH ROW EXECUTE FUNCTION test_fail_notification();
    `);
    return async () => {
        await pool.query("DROP TRIGGER IF EXISTS test_fail_notification_trg ON notifications; DROP FUNCTION IF EXISTS test_fail_notification();");
    };
}
