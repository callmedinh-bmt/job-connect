import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { computeCompleteness, computeCompletenessBreakdown, type CompletenessInput } from "./completeness";

const emptyProfile: CompletenessInput = {
    headline: "",
    bio: "",
    phone: null,
    studentCode: null,
    facultyId: null,
    majorId: null,
    yearOfStudy: null,
    goal: "",
    skillsCount: 0,
    projectsCount: 0,
    cvsCount: 0,
    githubUrl: null,
};

const fullProfile: CompletenessInput = {
    headline: "Sinh viên năm 3 CNTT",
    bio: "Yêu thích phát triển web và hệ thống phân tán",
    phone: "0912345678",
    studentCode: "B21DCCN001",
    facultyId: "11111111-1111-4111-8111-111111111111",
    majorId: "22222222-2222-4222-8222-222222222222",
    yearOfStudy: 3,
    goal: "Trở thành kỹ sư backend",
    skillsCount: 3,
    projectsCount: 1,
    cvsCount: 1,
    githubUrl: "https://github.com/student-ptit",
};

const arbOptText = fc.option(fc.string({ maxLength: 50 }), { nil: null });
const arbProfile: fc.Arbitrary<CompletenessInput> = fc.record({
    headline: arbOptText,
    bio: arbOptText,
    phone: arbOptText,
    studentCode: arbOptText,
    facultyId: arbOptText,
    majorId: arbOptText,
    yearOfStudy: fc.option(fc.integer({ min: -2, max: 10 }), { nil: null }),
    goal: arbOptText,
    skillsCount: fc.integer({ min: -5, max: 20 }),
    projectsCount: fc.integer({ min: -3, max: 10 }),
    cvsCount: fc.integer({ min: -3, max: 10 }),
    githubUrl: arbOptText,
});

describe("computeCompleteness", () => {
    it("hồ sơ trống đạt 0 điểm và hồ sơ đầy đủ đạt 100 điểm", () => {
        expect(computeCompleteness(emptyProfile)).toBe(0);
        expect(computeCompleteness(fullProfile)).toBe(100);
        const breakdown = computeCompletenessBreakdown(fullProfile);
        expect(breakdown.missing).toEqual([]);
        expect(
            breakdown.parts.basic +
                breakdown.parts.academic +
                breakdown.parts.goal +
                breakdown.parts.skills +
                breakdown.parts.projects +
                breakdown.parts.cv +
                breakdown.parts.github,
        ).toBe(100);
    });

    it("chuỗi toàn khoảng trắng không được tính điểm", () => {
        expect(
            computeCompleteness({
                ...emptyProfile,
                headline: "   ",
                bio: "\t\n",
                phone: "  ",
                studentCode: " ",
                goal: "   ",
                githubUrl: "   ",
            }),
        ).toBe(0);
    });

    it("kỹ năng cộng tối đa đến 3 kỹ năng, dự án/CV cộng từ 1 trở lên", () => {
        const s1 = computeCompleteness({ ...emptyProfile, skillsCount: 1 });
        const s2 = computeCompleteness({ ...emptyProfile, skillsCount: 2 });
        const s3 = computeCompleteness({ ...emptyProfile, skillsCount: 3 });
        const s10 = computeCompleteness({ ...emptyProfile, skillsCount: 10 });
        expect(s1).toBe(5);
        expect(s2).toBe(10);
        expect(s3).toBe(15);
        expect(s10).toBe(15);

        expect(computeCompleteness({ ...emptyProfile, projectsCount: 1 })).toBe(15);
        expect(computeCompleteness({ ...emptyProfile, projectsCount: 5 })).toBe(15);
        expect(computeCompleteness({ ...emptyProfile, cvsCount: 1 })).toBe(10);
        expect(computeCompleteness({ ...emptyProfile, cvsCount: 3 })).toBe(10);
    });

    it("invariant: điểm luôn là số nguyên trong [0, 100]", () => {
        fc.assert(
            fc.property(arbProfile, (p) => {
                const score = computeCompleteness(p);
                expect(Number.isInteger(score)).toBe(true);
                expect(score).toBeGreaterThanOrEqual(0);
                expect(score).toBeLessThanOrEqual(100);
            }),
        );
    });

    it("invariant: tổng các phần trong breakdown luôn bằng score", () => {
        fc.assert(
            fc.property(arbProfile, (p) => {
                const b = computeCompletenessBreakdown(p);
                const sum =
                    b.parts.basic +
                    b.parts.academic +
                    b.parts.goal +
                    b.parts.skills +
                    b.parts.projects +
                    b.parts.cv +
                    b.parts.github;
                expect(sum).toBe(b.score);
            }),
        );
    });

    it("invariant: tăng thêm thông tin (kỹ năng, dự án, CV, mục tiêu, GitHub) không bao giờ làm giảm điểm", () => {
        fc.assert(
            fc.property(
                arbProfile,
                fc.nat({ max: 10 }),
                fc.nat({ max: 5 }),
                fc.nat({ max: 5 }),
                (p, extraSkills, extraProjects, extraCvs) => {
                    const before = computeCompleteness(p);
                    const baseSkills = Math.max(0, p.skillsCount);
                    const baseProjects = Math.max(0, p.projectsCount);
                    const baseCvs = Math.max(0, p.cvsCount);
                    const after = computeCompleteness({
                        ...p,
                        goal: p.goal && p.goal.trim().length > 0 ? p.goal : "Mục tiêu nghề nghiệp",
                        githubUrl: p.githubUrl && p.githubUrl.trim().length > 0 ? p.githubUrl : "https://github.com/a",
                        skillsCount: baseSkills + extraSkills,
                        projectsCount: baseProjects + extraProjects,
                        cvsCount: baseCvs + extraCvs,
                    });
                    expect(after).toBeGreaterThanOrEqual(before);
                },
            ),
        );
    });
});
