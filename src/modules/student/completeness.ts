/**
 * Tính % hoàn thiện hồ sơ sinh viên (hàm thuần, tổng trọng số đúng 100).
 *
 * Bảng trọng số (tổng = 100):
 * - Thông tin cơ bản (15): headline (5) + bio (5) + phone (5)
 * - Học tập (20): studentCode (5) + facultyId (5) + majorId (5) + yearOfStudy (5)
 *   (GPA là tùy chọn nên không tính vào điểm bắt buộc)
 * - Mục tiêu (15): goal (15)
 * - Kỹ năng >= 3 (15): 5 điểm cho mỗi kỹ năng, tối đa 3 kỹ năng (15)
 * - Dự án / chứng chỉ / kinh nghiệm >= 1 (15): có ít nhất 1 mục (15)
 * - CV (10): có ít nhất 1 CV (10)
 * - GitHub (10): có liên kết GitHub (10)
 */
export interface CompletenessInput {
    headline?: string | null;
    bio?: string | null;
    phone?: string | null;
    studentCode?: string | null;
    facultyId?: string | null;
    majorId?: string | null;
    yearOfStudy?: number | null;
    goal?: string | null;
    skillsCount: number;
    projectsCount: number;
    cvsCount: number;
    githubUrl?: string | null;
}

export interface CompletenessBreakdown {
    score: number;
    parts: {
        basic: number;
        academic: number;
        goal: number;
        skills: number;
        projects: number;
        cv: number;
        github: number;
    };
    missing: string[];
}

const hasText = (v: string | null | undefined): boolean => typeof v === "string" && v.trim().length > 0;

const safeCount = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

/** Phân tích chi tiết từng phần điểm hoàn thiện hồ sơ và danh sách mục còn thiếu. */
export function computeCompletenessBreakdown(profile: CompletenessInput): CompletenessBreakdown {
    const basic = (hasText(profile.headline) ? 5 : 0) + (hasText(profile.bio) ? 5 : 0) + (hasText(profile.phone) ? 5 : 0);

    const hasYear = typeof profile.yearOfStudy === "number" && Number.isFinite(profile.yearOfStudy) && profile.yearOfStudy >= 1;
    const academic =
        (hasText(profile.studentCode) ? 5 : 0) +
        (hasText(profile.facultyId) ? 5 : 0) +
        (hasText(profile.majorId) ? 5 : 0) +
        (hasYear ? 5 : 0);

    const goal = hasText(profile.goal) ? 15 : 0;

    const skillsCount = safeCount(profile.skillsCount);
    const skills = Math.min(skillsCount, 3) * 5;

    const projectsCount = safeCount(profile.projectsCount);
    const projects = projectsCount >= 1 ? 15 : 0;

    const cvsCount = safeCount(profile.cvsCount);
    const cv = cvsCount >= 1 ? 10 : 0;

    const github = hasText(profile.githubUrl) ? 10 : 0;

    const missing: string[] = [];
    if (basic < 15) missing.push("Thông tin cơ bản (tiêu đề, giới thiệu, số điện thoại)");
    if (academic < 20) missing.push("Thông tin học tập (MSSV, khoa, ngành, năm học)");
    if (goal === 0) missing.push("Mục tiêu nghề nghiệp");
    if (skillsCount < 3) missing.push(`Thêm ${3 - skillsCount} kỹ năng (tối thiểu 3 kỹ năng)`);
    if (projects === 0) missing.push("Thêm ít nhất 1 dự án, chứng chỉ hoặc kinh nghiệm");
    if (cv === 0) missing.push("Tải lên ít nhất 1 CV");
    if (github === 0) missing.push("Thêm liên kết GitHub");

    const score = basic + academic + goal + skills + projects + cv + github;
    return {
        score,
        parts: { basic, academic, goal, skills, projects, cv, github },
        missing,
    };
}

/** Trả về số nguyên trong [0, 100] thể hiện % hoàn thiện hồ sơ. */
export function computeCompleteness(profile: CompletenessInput): number {
    return computeCompletenessBreakdown(profile).score;
}
