import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, schema } from "@/lib/db";
import { setSetting } from "@/modules/common/settings";
import {
    computeMatch,
    distribution,
    getExplanation,
    getMatchForStudent,
    recommendChallengesForStudent,
    reportWrongScore,
    setEmbedderForTests,
} from "@/modules/matching/service";
import type { TextEmbedder } from "@/modules/matching/embedding";
import { expectCode } from "./factories-challenge";
import { makeApplication, makeCompany, makeSchoolStaff, makeSkills, makeStudent, makeChallenge } from "./factories";

function makeFakeEmbedder(): TextEmbedder {
    return {
        modelVersion: "fake/e5-small@test",
        async embed(text: string): Promise<Float32Array> {
            const vec = new Float32Array(384);
            const lower = text.toLowerCase();
            // Hai chiều ngữ nghĩa đơn giản + thành phần ổn định theo ký tự để cosine nằm trong khoảng hợp lý
            vec[0] = lower.includes("react") || lower.includes("typescript") ? 1.5 : 0.2;
            vec[1] = lower.includes("docker") || lower.includes("postgresql") ? 1.2 : 0.3;
            for (let i = 0; i < text.length; i++) {
                const idx = 2 + (text.charCodeAt(i) % 382);
                vec[idx] = (vec[idx] ?? 0) + 0.05;
            }
            let normSq = 0;
            for (let i = 0; i < 384; i++) normSq += vec[i]! * vec[i]!;
            const norm = Math.sqrt(normSq) || 1;
            for (let i = 0; i < 384; i++) vec[i] = vec[i]! / norm;
            return vec;
        },
    };
}

describe("matching service smoke integration", () => {
    beforeEach(() => {
        setEmbedderForTests(makeFakeEmbedder());
    });

    afterAll(() => {
        setEmbedderForTests(null);
    });

    it("snapshot không đổi khi hồ sơ thay đổi, trong khi LIVE cập nhật", async () => {
        const skills = await makeSkills(["React", "TypeScript", "Docker"]);
        const company = await makeCompany();
        const student = await makeStudent({ skillIds: [skills[0]!.id] });
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            skillIds: [skills[0]!.id, skills[1]!.id],
        });
        const app = await makeApplication(challenge.id, student, "APPLIED");

        const snap1 = await computeMatch(challenge.id, student.studentId!, { snapshot: true, applicationId: app.id });
        expect(snap1).not.toBeNull();
        expect(snap1!.kind).toBe("SNAPSHOT");

        // Đổi hồ sơ sinh viên (thêm kỹ năng, dự án, thay đổi mục tiêu)
        await db.insert(schema.studentSkills).values({ studentId: student.studentId!, skillId: skills[1]!.id, level: 5 });
        await db.insert(schema.studentProjects).values({
            studentId: student.studentId!,
            kind: "PROJECT",
            title: "Dự án React TypeScript mới",
            description: "Xây dựng ứng dụng React và TypeScript",
            skillIds: [skills[0]!.id, skills[1]!.id],
        });
        await db
            .update(schema.studentProfiles)
            .set({ goal: "Chuyên gia React TypeScript" })
            .where(eq(schema.studentProfiles.id, student.studentId!));

        const liveAfter = await computeMatch(challenge.id, student.studentId!, { snapshot: false });
        const snap2 = await computeMatch(challenge.id, student.studentId!, { snapshot: true, applicationId: app.id });

        expect(liveAfter).not.toBeNull();
        expect(liveAfter!.fitScore).toBeGreaterThan(snap1!.fitScore);
        expect(snap2!.fitScore).toBe(snap1!.fitScore);
        expect(snap2!.inputHash).toBe(snap1!.inputHash);
        expect(snap2!.computedAt.getTime()).toBe(snap1!.computedAt.getTime());
    });

    it("khi tắt AI (match.enabled=false) thì không tính điểm và trả DISABLED", async () => {
        const skills = await makeSkills(["React", "PostgreSQL"]);
        const company = await makeCompany();
        const student = await makeStudent({ skillIds: [skills[0]!.id] });
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            skillIds: [skills[0]!.id],
        });

        await setSetting(db, "match.enabled", false, null);
        try {
            const res = await computeMatch(challenge.id, student.studentId!);
            expect(res).toBeNull();

            const view = await getMatchForStudent(student, challenge.id);
            expect(view.status).toBe("DISABLED");
            expect(view.fitScore).toBeNull();

            const rec = await recommendChallengesForStudent(student, 5);
            expect(rec.status).toBe("DISABLED");
            expect(rec.items).toEqual([]);
        } finally {
            await setSetting(db, "match.enabled", true, null);
        }
    });

    it("điểm AI thấp không tự động thay đổi trạng thái đơn ứng tuyển", async () => {
        const skills = await makeSkills(["Rust", "Kubernetes"]);
        const company = await makeCompany();
        const student = await makeStudent({ skillIds: [] });
        const { challenge } = await makeChallenge({
            companyId: company.companyId,
            createdBy: company.owner.id,
            status: "OPEN",
            skillIds: [skills[0]!.id, skills[1]!.id],
        });
        const app = await makeApplication(challenge.id, student, "APPLIED");

        const score = await computeMatch(challenge.id, student.studentId!, { snapshot: true, applicationId: app.id });
        expect(score).not.toBeNull();

        const [appAfter] = await db.select().from(schema.applications).where(eq(schema.applications.id, app.id));
        expect(appAfter!.status).toBe("APPLIED");
    });

    it("kiểm tra quyền xem điểm, ẩn khi tắt aiScoreVisible, ẩn potentialScore với sinh viên, gợi ý và phản hồi", async () => {
        const skills = await makeSkills(["React", "TypeScript"]);
        const companyA = await makeCompany();
        const companyB = await makeCompany();
        const school = await makeSchoolStaff();
        const student1 = await makeStudent({ skillIds: [skills[0]!.id, skills[1]!.id] });
        const student2 = await makeStudent({ skillIds: [skills[0]!.id] });

        const { challenge: chOpen } = await makeChallenge({
            companyId: companyA.companyId,
            createdBy: companyA.owner.id,
            status: "OPEN",
            skillIds: [skills[0]!.id, skills[1]!.id],
        });
        await makeChallenge({
            companyId: companyA.companyId,
            createdBy: companyA.owner.id,
            status: "DRAFT",
            skillIds: [skills[0]!.id],
        });

        const app1 = await makeApplication(chOpen.id, student1, "APPLIED");
        await computeMatch(chOpen.id, student1.studentId!, { snapshot: true, applicationId: app1.id });
        await computeMatch(chOpen.id, student1.studentId!, { snapshot: false });

        // Sinh viên xem điểm của chính mình: không thấy potentialScore
        const studentExplain = await getExplanation(student1, chOpen.id);
        expect(studentExplain.status).toBe("READY");
        expect(studentExplain.fitScore).not.toBeNull();
        expect(studentExplain.potentialScore).toBeNull();

        // Sinh viên xem điểm người khác -> NOT_FOUND (chống IDOR)
        await expectCode(getExplanation(student2, chOpen.id, student1.studentId!), "NOT_FOUND");

        // Doanh nghiệp A xem ứng viên của mình: thấy cả potentialScore
        const companyExplain = await getExplanation(companyA.recruiter, chOpen.id, student1.studentId!);
        expect(companyExplain.status).toBe("READY");
        expect(companyExplain.potentialScore).not.toBeNull();

        // Doanh nghiệp B (người ngoài) -> NOT_FOUND
        await expectCode(getExplanation(companyB.owner, chOpen.id, student1.studentId!), "NOT_FOUND");
        // Doanh nghiệp A xem sinh viên chưa ứng tuyển -> NOT_FOUND
        await expectCode(getExplanation(companyA.owner, chOpen.id, student2.studentId!), "NOT_FOUND");

        // Sinh viên tắt aiScoreVisible -> Doanh nghiệp thấy HIDDEN_BY_STUDENT và distribution đếm ẩn
        await db
            .update(schema.studentProfiles)
            .set({ aiScoreVisible: false })
            .where(eq(schema.studentProfiles.id, student1.studentId!));

        const hiddenExplain = await getExplanation(companyA.recruiter, chOpen.id, student1.studentId!);
        expect(hiddenExplain.status).toBe("HIDDEN_BY_STUDENT");
        expect(hiddenExplain.fitScore).toBeNull();

        const dist = await distribution(companyA.recruiter, chOpen.id);
        expect(dist.totalApplicants).toBe(1);
        expect(dist.hiddenByStudentCount).toBe(1);

        // Gợi ý chỉ trả bài toán OPEN
        const recs = await recommendChallengesForStudent(student1, 10);
        expect(recs.status).toBe("READY");
        expect(recs.items.some((i) => i.challengeId === chOpen.id)).toBe(true);
        expect(recs.items).toHaveLength(1);

        // Báo điểm chưa đúng -> tạo match_feedback + thông báo SCHOOL
        const fb = await reportWrongScore(student1, {
            challengeId: chOpen.id,
            message: "Kỹ năng React của em đã có dự án chứng minh nhưng điểm chưa phản ánh đúng.",
        });
        expect(fb.status).toBe("OPEN");

        const schoolNotifs = await db
            .select()
            .from(schema.notifications)
            .where(and(eq(schema.notifications.userId, school.id), eq(schema.notifications.type, "AI_FEEDBACK")));
        expect(schoolNotifs).toHaveLength(1);
    });
});
