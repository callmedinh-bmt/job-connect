import { moduleLogger } from "@/lib/logger";
import { FIT_COMPONENT_LABEL } from "@/modules/common/labels";
import type { MatchComponents, MatchExplanation } from "./schema";
import { fitLabel, suggestActions, type FitComponent, type FitLabel } from "./score";

const log = moduleLogger("matching.explain");

export interface ExplanationInput {
    fitScore: number;
    fitLabel: FitLabel;
    components: MatchExplanation["components"];
    matchedSkills: string[];
    missingSkills: string[];
    missingData: string[];
    actions: string[];
    profileExcerpt?: string;
    challengeExcerpt?: string;
}

export interface ExplanationProvider {
    explain(input: ExplanationInput): Promise<string[]>;
}

const PII_KEYS = new Set([
    "name",
    "fullName",
    "full_name",
    "email",
    "phone",
    "studentCode",
    "student_code",
    "image",
    "avatar",
    "gender",
    "dateOfBirth",
    "date_of_birth",
    "dob",
    "hometown",
    "ethnicity",
    "religion",
    "health",
    "healthStatus",
    "gpa",
]);

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_RE = /(?:\+?84|0)(?:[\s.-]?\d){8,10}\b/g;
const LABELED_PII_RE = /(?:họ\s*(?:và\s*)?tên|tên\s*sinh\s*viên|email|điện\s*thoại|sđt|phone|mssv|ngày\s*sinh|giới\s*tính|quê\s*quán|gpa)\s*[:=]\s*[^\n,;.<]+/gi;
const INJECTION_RE = /(?:<\/?(?:system|assistant|user|instruction)[^>]*>|```[\s\S]*?```|\b(?:ignore\s+previous|system\s+prompt)\b)/gi;

/** Che email, số điện thoại và các nhãn định danh cá nhân trước khi đưa ra ngoài. */
export function scrubPiiText(text: string): string {
    return text
        .replace(EMAIL_RE, "[đã ẩn email]")
        .replace(PHONE_RE, "[đã ẩn SĐT]")
        .replace(LABELED_PII_RE, "[đã ẩn thông tin cá nhân]");
}

/** Làm sạch nội dung hồ sơ/bài toán không tin cậy để tránh prompt injection khi gửi LLM. */
export function sanitizeUntrustedText(text: string, maxLen = 600): string {
    const scrubbed = scrubPiiText(text)
        .replace(INJECTION_RE, " ")
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    return scrubbed.length > maxLen ? `${scrubbed.slice(0, maxLen)}…` : scrubbed;
}

/** Loại bỏ hoàn toàn trường PII và làm sạch dữ liệu không tin cậy trước khi gọi LLM. */
export function sanitizeExplanationInput(input: ExplanationInput): ExplanationInput {
    const safeObj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as unknown as Record<string, unknown>)) {
        if (!PII_KEYS.has(k)) {
            safeObj[k] = v;
        }
    }

    const base = safeObj as unknown as ExplanationInput;
    return {
        fitScore: base.fitScore,
        fitLabel: base.fitLabel,
        components: base.components.map((c) => ({ ...c })),
        matchedSkills: base.matchedSkills.map((s) => sanitizeUntrustedText(s, 100)),
        missingSkills: base.missingSkills.map((s) => sanitizeUntrustedText(s, 100)),
        missingData: base.missingData.map((s) => sanitizeUntrustedText(s, 120)),
        actions: base.actions.map((s) => sanitizeUntrustedText(s, 160)),
        ...(base.profileExcerpt ? { profileExcerpt: sanitizeUntrustedText(base.profileExcerpt, 600) } : {}),
        ...(base.challengeExcerpt ? { challengeExcerpt: sanitizeUntrustedText(base.challengeExcerpt, 600) } : {}),
    };
}

/** Trình sinh giải thích mặc định bằng mẫu câu từ dữ liệu thật (không gọi LLM). */
export class TemplateExplanationProvider implements ExplanationProvider {
    async explain(input: ExplanationInput): Promise<string[]> {
        const lines: string[] = [
            `Mức độ phù hợp đạt ${Math.round(input.fitScore)}/100 (${input.fitLabel}).`,
        ];

        const active = input.components
            .filter((c) => c.score !== null && c.weight > 0)
            .map((c) => `${c.label}: ${Math.round(c.score!)}/100 (trọng số ${Math.round(c.weight * 100)}%)`);
        if (active.length > 0) {
            lines.push(`Chi tiết thành phần: ${active.join("; ")}.`);
        }

        if (input.matchedSkills.length > 0) {
            lines.push(`Kỹ năng đáp ứng: ${input.matchedSkills.join(", ")}.`);
        }
        if (input.missingSkills.length > 0) {
            lines.push(`Kỹ năng cần bổ sung: ${input.missingSkills.join(", ")}.`);
        }
        if (input.actions.length > 0) {
            lines.push(`Việc nên làm: ${input.actions.slice(0, 3).join("; ")}.`);
        }
        if (input.missingData.length > 0) {
            lines.push(`Hồ sơ còn thiếu: ${input.missingData.join(", ")}.`);
        }
        return lines;
    }
}

/** Bọc LLM provider với lọc PII, tách dữ liệu không tin cậy và fallback về mẫu câu khi lỗi. */
export class SafeLlmExplanationProvider implements ExplanationProvider {
    constructor(
        private readonly llm: ExplanationProvider,
        private readonly fallback: ExplanationProvider = new TemplateExplanationProvider(),
    ) {}

    async explain(input: ExplanationInput): Promise<string[]> {
        const safeInput = sanitizeExplanationInput(input);
        try {
            const lines = await this.llm.explain(safeInput);
            if (!Array.isArray(lines) || lines.length === 0) {
                throw new Error("LLM trả về danh sách giải thích rỗng");
            }
            const cleaned = lines
                .filter((line): line is string => typeof line === "string" && line.trim().length > 0)
                .map((line) => scrubPiiText(line.trim()));
            if (cleaned.length === 0) {
                throw new Error("LLM không tạo được câu giải thích hợp lệ");
            }
            return cleaned;
        } catch (err) {
            log.warn({ err: err instanceof Error ? err.message : String(err) }, "llm explanation failed, falling back to template");
            return this.fallback.explain(safeInput);
        }
    }
}

/** Mặc định dùng TemplateExplanationProvider; chỉ bật LLM khi EXPLANATION_PROVIDER=llm và có provider hợp lệ. */
export function getExplanationProvider(llmProvider?: ExplanationProvider | null): ExplanationProvider {
    const mode = process.env.EXPLANATION_PROVIDER ?? "template";
    const template = new TemplateExplanationProvider();
    if (mode === "llm" && llmProvider) {
        return new SafeLlmExplanationProvider(llmProvider, template);
    }
    return template;
}

const COMPONENT_ORDER: FitComponent[] = ["required", "content", "preferred", "conditions"];

export function buildMatchExplanation(params: {
    components: MatchComponents;
    effectiveWeights: Partial<Record<FitComponent, number>>;
    matchedSkills: string[];
    missingSkills: string[];
    missingData: string[];
    potential?: MatchExplanation["potential"];
}): MatchExplanation {
    const components: MatchExplanation["components"] = COMPONENT_ORDER.map((key) => ({
        key,
        label: FIT_COMPONENT_LABEL[key],
        score: params.components[key] === null ? null : Math.round(params.components[key]!),
        weight: Number(((params.effectiveWeights[key] ?? 0) / 100).toFixed(4)),
    }));

    const actions = suggestActions(params.missingSkills, params.missingData);

    return {
        components,
        matchedSkills: params.matchedSkills,
        missingSkills: params.missingSkills,
        actions,
        missingData: params.missingData,
        ...(params.potential ? { potential: params.potential } : {}),
    };
}

export function toExplanationInput(fitScore: number, explanation: MatchExplanation): ExplanationInput {
    return {
        fitScore,
        fitLabel: fitLabel(fitScore),
        components: explanation.components,
        matchedSkills: explanation.matchedSkills,
        missingSkills: explanation.missingSkills,
        missingData: explanation.missingData,
        actions: explanation.actions,
    };
}
