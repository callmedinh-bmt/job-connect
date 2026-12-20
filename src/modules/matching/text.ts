import { createHash } from "node:crypto";
import { PROJECT_KIND_LABEL } from "@/modules/common/labels";

export interface ProfileTextSource {
    headline?: string | null;
    bio?: string | null;
    goal?: string | null;
}

export interface ProjectTextSource {
    kind?: "PROJECT" | "CERTIFICATE" | "EXPERIENCE" | string;
    title: string;
    description?: string | null;
    issuer?: string | null;
    skillNames?: string[];
}

export interface SkillTextSource {
    name: string;
    level?: number | null;
    proven?: boolean;
}

export interface ChallengeTextSource {
    title: string;
    context?: string | null;
    problem?: string | null;
    requirements?: string | null;
    deliverables?: string | null;
}

export interface ChallengeSkillTextSource {
    name: string;
    kind?: "REQUIRED" | "PREFERRED" | string;
    level?: number | null;
}

function clean(value: string | null | undefined): string {
    return (value ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
}

function formatSkillLine(skill: SkillTextSource): string {
    const name = clean(skill.name);
    if (!name) return "";
    const level = typeof skill.level === "number" && Number.isFinite(skill.level) ? ` mức ${skill.level}/5` : "";
    const tag = skill.proven ? " (có bằng chứng)" : "";
    return `${name}${level}${tag}`;
}

function formatProjectLine(project: ProjectTextSource): string {
    const title = clean(project.title);
    if (!title) return "";
    const kindKey = project.kind as keyof typeof PROJECT_KIND_LABEL;
    const kindLabel = PROJECT_KIND_LABEL[kindKey] ?? "Dự án";
    const issuer = clean(project.issuer);
    const desc = clean(project.description);
    const skills = (project.skillNames ?? []).map(clean).filter(Boolean).sort((a, b) => a.localeCompare(b, "vi"));

    const parts = [`[${kindLabel}] ${title}`];
    if (issuer) parts.push(`Đơn vị: ${issuer}`);
    if (desc) parts.push(desc);
    if (skills.length > 0) parts.push(`Kỹ năng: ${skills.join(", ")}`);
    return parts.join(" - ");
}

/**
 * Tạo văn bản chuẩn hóa từ hồ sơ sinh viên để tạo embedding.
 * Tuyệt đối chỉ đọc dự án, kinh nghiệm, mục tiêu, kỹ năng; bỏ qua mọi thông tin định danh/nhạy cảm
 * (họ tên, ảnh, giới tính, ngày sinh, quê quán, dân tộc, tôn giáo, sức khỏe, GPA, email, điện thoại).
 */
export function buildProfileText(
    profile: ProfileTextSource,
    projects: ProjectTextSource[] = [],
    skills: SkillTextSource[] = [],
): string {
    const lines: string[] = [];

    const headline = clean(profile.headline);
    const bio = clean(profile.bio);
    const goal = clean(profile.goal);

    if (headline) lines.push(`Tóm tắt: ${headline}`);
    if (bio) lines.push(`Kinh nghiệm và giới thiệu: ${bio}`);
    if (goal) lines.push(`Mục tiêu: ${goal}`);

    const skillLines = skills
        .map(formatSkillLine)
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, "vi"));
    if (skillLines.length > 0) {
        lines.push(`Kỹ năng: ${skillLines.join("; ")}`);
    }

    const projectLines = projects
        .map(formatProjectLine)
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, "vi"));
    if (projectLines.length > 0) {
        lines.push(`Dự án và kinh nghiệm:\n${projectLines.join("\n")}`);
    }

    return lines.join("\n");
}

/** Tạo văn bản chuẩn hóa từ bài toán doanh nghiệp (tiêu đề, bối cảnh, vấn đề, yêu cầu, sản phẩm). */
export function buildChallengeText(
    challenge: ChallengeTextSource,
    skills: ChallengeSkillTextSource[] = [],
): string {
    const lines: string[] = [];

    const title = clean(challenge.title);
    const context = clean(challenge.context);
    const problem = clean(challenge.problem);
    const requirements = clean(challenge.requirements);
    const deliverables = clean(challenge.deliverables);

    if (title) lines.push(`Tiêu đề: ${title}`);
    if (context) lines.push(`Bối cảnh: ${context}`);
    if (problem) lines.push(`Vấn đề: ${problem}`);
    if (requirements) lines.push(`Yêu cầu: ${requirements}`);
    if (deliverables) lines.push(`Sản phẩm cần nộp: ${deliverables}`);

    const skillLines = skills
        .map((s) => {
            const name = clean(s.name);
            if (!name) return "";
            const kind = s.kind === "PREFERRED" ? "ưu tiên" : "bắt buộc";
            const level = typeof s.level === "number" ? ` mức ${s.level}/5` : "";
            return `${name} (${kind}${level})`;
        })
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, "vi"));
    if (skillLines.length > 0) {
        lines.push(`Kỹ năng yêu cầu: ${skillLines.join("; ")}`);
    }

    return lines.join("\n");
}

/** Băm SHA-256 hex ổn định (chuẩn hóa NFC trước khi băm) để phát hiện thay đổi nội dung. */
export function hashContent(text: string): string {
    return createHash("sha256").update(text.normalize("NFC"), "utf8").digest("hex");
}
