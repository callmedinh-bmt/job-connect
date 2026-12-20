import { sanitizeChallengeHtml } from "@/components/challenge/sanitize";
import type { ChallengeStatus, IpOwnership, ReviewDecision, SkillKind, WorkMode } from "@/modules/common/enums";

export interface CompanyChallengeRow {
    id: string;
    title: string;
    status: ChallengeStatus;
    field: string;
    workMode: WorkMode;
    estimatedHours: number;
    candidateSlots: number;
    positions: number;
    applyDeadline: string | null;
    submitDeadline: string | null;
    resultsDueAt: string | null;
    resultsPublishedAt: string | null;
    createdAt: string;
    applicationsCount: number;
    shortlistedCount: number;
    pendingGradingCount: number;
}

export interface CatalogSkill {
    id: string;
    name: string;
    slug: string;
    category: string;
}

export interface CatalogMajor {
    id: string;
    name: string;
    code: string;
    facultyName: string;
}

export interface DraftSkillInput {
    skillId: string;
    kind: SkillKind;
    level: number;
}

export interface DraftCriterionInput {
    id: string;
    name: string;
    description: string;
    category: string;
    weight: number;
}

export interface ChallengeFormDraft {
    title: string;
    summary: string;
    field: string;
    position: string;
    workMode: WorkMode;
    location: string;
    context: string;
    problem: string;
    requirements: string;
    deliverables: string;
    benefitType: string;
    benefitMin: string;
    benefitMax: string;
    benefitsText: string;
    ipOwnership: IpOwnership;
    ipTermsText: string;
    estimatedHours: string;
    candidateSlots: string;
    positions: string;
    opensAt: string;
    applyDeadline: string;
    workStartsAt: string;
    submitDeadline: string;
    gpaFilterEnabled: boolean;
    minGpa: string;
    targetYears: number[];
    targetMajorIds: string[];
    hoursPerWeek: string;
    skills: DraftSkillInput[];
    criteria: DraftCriterionInput[];
}

export interface ChallengeReviewItem {
    id: string;
    decision: ReviewDecision;
    reason: string;
    checklist: Record<string, boolean>;
    sectionComments: Record<string, string>;
    version: number;
    reviewerName: string;
    createdAt: string;
}

export interface ChallengeAuditEvent {
    id: string;
    action: string;
    actorName: string | null;
    beforeStatus: string | null;
    afterStatus: string | null;
    reason: string | null;
    createdAt: string;
}

export interface ChallengeQuestionManageItem {
    id: string;
    question: string;
    answer: string | null;
    answeredAt: string | null;
    createdAt: string;
    askerName: string;
}

export interface ChallengeOperateData {
    id: string;
    status: ChallengeStatus;
    title: string;
    summary: string;
    field: string;
    position: string;
    workMode: WorkMode;
    location: string;
    context: string;
    problem: string;
    requirements: string;
    deliverables: string;
    benefitType: string;
    benefitMin: number | null;
    benefitMax: number | null;
    benefitsText: string;
    ipOwnership: IpOwnership;
    ipTermsText: string;
    estimatedHours: number;
    candidateSlots: number;
    positions: number;
    opensAt: string | null;
    applyDeadline: string | null;
    workStartsAt: string | null;
    submitDeadline: string | null;
    resultsDueAt: string | null;
    resultsPublishedAt: string | null;
    cancelReason: string | null;
    criteriaLockedAt: string | null;
    createdAt: string;
    updatedAt: string;
    companyName: string;
    skills: {
        id: string;
        skillId: string;
        name: string;
        category: string;
        kind: SkillKind;
        level: number;
    }[];
    criteria: {
        id: string;
        position: number;
        name: string;
        description: string;
        category: string;
        weight: number;
    }[];
    questions: ChallengeQuestionManageItem[];
    reviews: ChallengeReviewItem[];
    auditEvents: ChallengeAuditEvent[];
    stats: {
        applicationsCount: number;
        shortlistedCount: number;
        submittedCount: number;
        pendingGradingCount: number;
        gradedCount: number;
        interviewsCount: number;
    };
}

export const FIELD_OPTIONS = [
    "Công nghệ thông tin",
    "An toàn thông tin",
    "Khoa học dữ liệu & AI",
    "Kỹ thuật điện tử - Viễn thông",
    "Thiết kế & Đa phương tiện",
    "Kinh tế số & Marketing",
    "Quản trị & Vận hành",
    "Khác",
] as const;

export const BENEFIT_TYPE_OPTIONS = [
    "Trợ cấp",
    "Lương thực tập",
    "Học bổng / Thưởng dự án",
    "Cơ hội chính thức",
    "Thỏa thuận",
] as const;

export const CRITERION_CATEGORY_OPTIONS = [
    "Kỹ thuật",
    "Tư duy giải quyết vấn đề",
    "Chất lượng sản phẩm",
    "Trình bày & Tài liệu",
    "Sáng tạo",
    "Chung",
] as const;

export const REVIEW_SECTION_LABELS: Record<string, string> = {
    info: "Thông tin tuyển dụng",
    problem: "Bài toán & Yêu cầu",
    deliverables: "Sản phẩm nộp",
    criteria: "Tiêu chí chấm điểm",
    timeline: "Mốc thời gian & Quy mô",
    benefits: "Quyền lợi & Điều khoản sở hữu",
    general: "Nhận xét chung",
};

export interface CriteriaTemplate {
    id: string;
    label: string;
    description: string;
    items: Omit<DraftCriterionInput, "id">[];
}

export const CRITERIA_TEMPLATES: CriteriaTemplate[] = [
    {
        id: "software",
        label: "Kỹ thuật phần mềm",
        description: "Phù hợp bài toán Backend, Fullstack, Mobile",
        items: [
            { name: "Đáp ứng yêu cầu chức năng", category: "Chất lượng sản phẩm", weight: 35, description: "Hoàn thành đầy đủ các tính năng và luồng nghiệp vụ đề ra." },
            { name: "Kiến trúc & Chất lượng mã nguồn", category: "Kỹ thuật", weight: 30, description: "Cấu trúc rõ ràng, dễ bảo trì, xử lý lỗi và bảo mật hợp lý." },
            { name: "Kiểm thử & Độ ổn định", category: "Kỹ thuật", weight: 20, description: "Có kiểm thử trường hợp biên, ứng dụng chạy ổn định." },
            { name: "Tài liệu & Hướng dẫn chạy", category: "Trình bày & Tài liệu", weight: 15, description: "README đầy đủ, trình bày quyết định kỹ thuật mạch lạc." },
        ],
    },
    {
        id: "frontend",
        label: "Frontend & UI/UX",
        description: "Phù hợp bài toán giao diện web, thiết kế sản phẩm",
        items: [
            { name: "Trải nghiệm người dùng & Bố cục", category: "Chất lượng sản phẩm", weight: 30, description: "Rõ thứ bậc thông tin, thao tác tự nhiên, dễ dùng." },
            { name: "Tương thích đa thiết bị & Trạng thái", category: "Kỹ thuật", weight: 25, description: "Hiển thị tốt trên mobile/desktop, đủ loading/rỗng/lỗi." },
            { name: "Chất lượng mã & Khả năng truy cập", category: "Kỹ thuật", weight: 25, description: "Component tái sử dụng tốt, dùng được bàn phím, HTML ngữ nghĩa." },
            { name: "Tính thẩm mỹ & Chi tiết hoàn thiện", category: "Sáng tạo", weight: 20, description: "Nhất quán màu sắc, khoảng cách, chữ rõ ràng." },
        ],
    },
    {
        id: "data-ai",
        label: "Dữ liệu & AI",
        description: "Phù hợp bài toán phân tích dữ liệu, học máy",
        items: [
            { name: "Khám phá & Tiền xử lý dữ liệu", category: "Tư duy giải quyết vấn đề", weight: 25, description: "Phát hiện đúng vấn đề dữ liệu, làm sạch và chọn đặc trưng hợp lý." },
            { name: "Phương pháp & Hiệu quả mô hình", category: "Kỹ thuật", weight: 35, description: "Lựa chọn mô hình phù hợp, đánh giá đúng metric, không rò rỉ dữ liệu." },
            { name: "Khả năng tái lập & Mã nguồn", category: "Kỹ thuật", weight: 20, description: "Notebook/script sạch, chạy lại được kết quả." },
            { name: "Báo cáo phân tích & Đề xuất", category: "Trình bày & Tài liệu", weight: 20, description: "Trực quan hóa rõ ràng, rút ra kết luận có ích cho nghiệp vụ." },
        ],
    },
    {
        id: "business",
        label: "Sản phẩm & Kinh doanh",
        description: "Phù hợp bài toán BA, Product, Marketing",
        items: [
            { name: "Phân tích vấn đề & Insight", category: "Tư duy giải quyết vấn đề", weight: 30, description: "Lập luận chặt chẽ, có dẫn chứng và số liệu." },
            { name: "Tính khả thi của giải pháp", category: "Chất lượng sản phẩm", weight: 30, description: "Kế hoạch triển khai thực tế, phù hợp nguồn lực và mục tiêu." },
            { name: "Tư duy sáng tạo & Khác biệt", category: "Sáng tạo", weight: 20, description: "Đề xuất cách tiếp cận mới, tạo giá trị rõ ràng." },
            { name: "Cấu trúc & Trình bày báo cáo", category: "Trình bày & Tài liệu", weight: 20, description: "Ngắn gọn, mạch lạc, dễ theo dõi." },
        ],
    },
];

export const CANCELLABLE_STATUSES: ReadonlySet<ChallengeStatus> = new Set([
    "DRAFT",
    "PENDING_REVIEW",
    "CHANGES_REQUESTED",
    "APPROVED",
    "OPEN",
    "SCREENING",
    "IN_PROGRESS",
]);

export const EDITABLE_STATUSES: ReadonlySet<ChallengeStatus> = new Set(["DRAFT", "CHANGES_REQUESTED"]);

/** Chuyển ISO string sang giá trị input datetime-local theo giờ địa phương trình duyệt (hoặc Asia/Ho_Chi_Minh). */
export function toDateTimeLocalValue(iso: string | null | undefined): string {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    // Format theo múi giờ Asia/Ho_Chi_Minh (UTC+7) để khớp hiển thị toàn hệ thống
    const vnMs = d.getTime() + 7 * 3_600_000;
    const vn = new Date(vnMs);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${vn.getUTCFullYear()}-${pad(vn.getUTCMonth() + 1)}-${pad(vn.getUTCDate())}T${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}`;
}

/** Chuyển giá trị input datetime-local (giờ VN UTC+7) sang ISO string gửi server. */
export function fromDateTimeLocalValue(val: string): string | null {
    const trimmed = val.trim();
    if (!trimmed) return null;
    // Gắn múi giờ +07:00 để không phụ thuộc múi giờ máy người dùng
    const withTz = /([+-]\d{2}:\d{2}|Z)$/.test(trimmed) ? trimmed : `${trimmed}:00+07:00`;
    const d = new Date(withTz);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function createDefaultDraft(): ChallengeFormDraft {
    return {
        title: "",
        summary: "",
        field: "Công nghệ thông tin",
        position: "",
        workMode: "HYBRID",
        location: "",
        context: "",
        problem: "",
        requirements: "",
        deliverables: "",
        benefitType: "Trợ cấp",
        benefitMin: "",
        benefitMax: "",
        benefitsText: "",
        ipOwnership: "STUDENT",
        ipTermsText: "",
        estimatedHours: "8",
        candidateSlots: "10",
        positions: "1",
        opensAt: "",
        applyDeadline: "",
        workStartsAt: "",
        submitDeadline: "",
        gpaFilterEnabled: false,
        minGpa: "",
        targetYears: [],
        targetMajorIds: [],
        hoursPerWeek: "",
        skills: [],
        criteria: CRITERIA_TEMPLATES[0]!.items.map((item, idx) => ({
            ...item,
            id: `crit-init-${idx + 1}`,
        })),
    };
}

/** Chuyển markdown đơn giản sang HTML rồi làm sạch bằng sanitizeChallengeHtml. */
export function renderSafeMarkdownPreview(raw: string): string {
    if (!raw || !raw.trim()) return "";
    // Nếu người dùng đã nhập thẻ HTML thì chuyển thẳng qua sanitize
    if (/<\/?(?:p|div|ul|ol|li|h[2-4]|strong|em|pre|code|blockquote)\b/i.test(raw)) {
        return sanitizeChallengeHtml(raw);
    }

    const lines = raw.replace(/\r\n/g, "\n").split("\n");
    const htmlParts: string[] = [];
    let inUl = false;
    let inOl = false;

    const formatInline = (text: string): string => {
        const escaped = text
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
        return escaped
            .replace(/`([^`]+)`/g, "<code>$1</code>")
            .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
            .replace(/\*([^*]+)\*/g, "<em>$1</em>");
    };

    const closeLists = () => {
        if (inUl) {
            htmlParts.push("</ul>");
            inUl = false;
        }
        if (inOl) {
            htmlParts.push("</ol>");
            inOl = false;
        }
    };

    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
            closeLists();
            continue;
        }
        if (trimmed.startsWith("### ")) {
            closeLists();
            htmlParts.push(`<h4>${formatInline(trimmed.slice(4))}</h4>`);
        } else if (trimmed.startsWith("## ")) {
            closeLists();
            htmlParts.push(`<h3>${formatInline(trimmed.slice(3))}</h3>`);
        } else if (trimmed.startsWith("# ")) {
            closeLists();
            htmlParts.push(`<h2>${formatInline(trimmed.slice(2))}</h2>`);
        } else if (/^[-*]\s+/.test(trimmed)) {
            if (inOl) {
                htmlParts.push("</ol>");
                inOl = false;
            }
            if (!inUl) {
                htmlParts.push("<ul>");
                inUl = true;
            }
            htmlParts.push(`<li>${formatInline(trimmed.replace(/^[-*]\s+/, ""))}</li>`);
        } else if (/^\d+\.\s+/.test(trimmed)) {
            if (inUl) {
                htmlParts.push("</ul>");
                inUl = false;
            }
            if (!inOl) {
                htmlParts.push("<ol>");
                inOl = true;
            }
            htmlParts.push(`<li>${formatInline(trimmed.replace(/^\d+\.\s+/, ""))}</li>`);
        } else if (trimmed.startsWith("> ")) {
            closeLists();
            htmlParts.push(`<blockquote><p>${formatInline(trimmed.slice(2))}</p></blockquote>`);
        } else {
            closeLists();
            htmlParts.push(`<p>${formatInline(trimmed)}</p>`);
        }
    }
    closeLists();
    return sanitizeChallengeHtml(htmlParts.join(""));
}

export function getNextDeadlineInfo(row: {
    status: ChallengeStatus;
    applyDeadline: string | null;
    submitDeadline: string | null;
    resultsDueAt: string | null;
}): { label: string; at: string | null } {
    if (row.status === "OPEN" || row.status === "APPROVED" || row.status === "DRAFT" || row.status === "PENDING_REVIEW" || row.status === "CHANGES_REQUESTED") {
        return { label: "Hạn ứng tuyển", at: row.applyDeadline };
    }
    if (row.status === "SCREENING" || row.status === "IN_PROGRESS") {
        return { label: "Hạn nộp bài", at: row.submitDeadline };
    }
    if (row.status === "GRADING") {
        return { label: "Hạn công bố", at: row.resultsDueAt };
    }
    return { label: "Hạn nộp bài", at: row.submitDeadline ?? row.applyDeadline };
}
