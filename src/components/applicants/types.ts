import type { ApplicationStatus, ChallengeStatus, ProjectKind, SkillKind } from "@/modules/common/enums";
import type { MatchComponents, MatchExplanation } from "@/modules/matching/schema";
import type { DistributionBin, MatchAvailabilityStatus } from "@/modules/matching/queries";

export interface SnapshotSkill {
    skillId: string;
    name: string;
    slug?: string;
    category?: string;
    level: number;
    evidenceUrl: string | null;
}

export interface SnapshotProject {
    id: string;
    kind: ProjectKind;
    title: string;
    description: string;
    url: string | null;
    issuer: string | null;
    skillIds: string[];
    startedAt: string | null;
    endedAt: string | null;
}

export interface ParsedProfileSnapshot {
    studentId: string | null;
    fullName: string | null;
    studentCode: string | null;
    schoolName: string | null;
    facultyName: string | null;
    majorId: string | null;
    majorName: string | null;
    yearOfStudy: number | null;
    gpa: number | null;
    headline: string | null;
    bio: string | null;
    goal: string | null;
    hoursPerWeek: number | null;
    preferredLocation: string | null;
    openToRemote: boolean;
    githubUrl: string | null;
    linkedinUrl: string | null;
    completeness: number | null;
    verifiedAt: string | null;
    skills: SnapshotSkill[];
    projects: SnapshotProject[];
}

export interface ChallengeSkillSummary {
    skillId: string;
    name: string;
    kind: SkillKind;
    level: number;
}

export interface ApplicantItem {
    id: string;
    challengeId: string;
    studentId: string;
    status: ApplicationStatus;
    motivation: string;
    cvId: string | null;
    cvCopyName: string | null;
    appliedAt: string;
    shortlistedAt: string | null;
    submittedAt: string | null;
    decidedAt: string | null;
    statusReason: string | null;
    student: {
        id: string;
        fullName: string;
        studentCode: string | null;
        majorId: string | null;
        majorName: string | null;
        yearOfStudy: number | null;
        gpa: number | null;
        email: string | null;
        phone: string | null;
        aiScoreVisible: boolean;
    };
    fitScore: number | null;
    potentialScore: number | null;
    workScore: number | null;
    rank: number | null;
    snapshot: ParsedProfileSnapshot;
}

export interface ChallengeApplicantContext {
    id: string;
    title: string;
    status: ChallengeStatus;
    candidateSlots: number;
    holdingSlots: number;
    slotsLeft: number;
    gpaFilterEnabled: boolean;
    minGpa: number | null;
    skills: ChallengeSkillSummary[];
}

export interface ApplicantsDistributionData {
    totalApplicants: number;
    hiddenByStudentCount: number;
    pendingCount: number;
    avgFitScore: number | null;
    avgPotentialScore: number | null;
    fitBins: DistributionBin[];
    potentialBins: DistributionBin[];
}

export interface FilterOption {
    id: string;
    name: string;
}

export type ApplicantSortKey = "applied" | "fit" | "potential" | "workScore" | "gpa";

export interface ApplicantsFilterState {
    q: string;
    status: string;
    majorId: string;
    skillIds: string[];
    minGpa: string;
    fitMin: number | null;
    fitMax: number | null;
    potentialMin: number | null;
    workScoreMin: number | null;
    requiredMet: boolean;
    hasEvidence: boolean;
    hasPrevious: boolean;
    sort: ApplicantSortKey;
}

export interface SerializedMatchExplain {
    status: MatchAvailabilityStatus;
    kind?: "LIVE" | "SNAPSHOT";
    fitScore: number | null;
    potentialScore: number | null;
    label: string | null;
    components: MatchComponents | null;
    explanation: MatchExplanation | null;
    summaryLines?: string[];
    algorithmVersion?: number;
    modelVersion?: string;
    computedAt?: string | null;
}

export interface ApplicantSubmissionVersion {
    version: number;
    submittedAt: string;
    isFinal: boolean;
    repoUrl: string | null;
    demoUrl: string | null;
    videoUrl: string | null;
    notes: string;
    files: { id: string; fileName: string; size: number; kind: string }[];
}

export interface ApplicantStatusHistoryItem {
    id: string;
    fromStatus: ApplicationStatus | null;
    toStatus: ApplicationStatus;
    reason: string | null;
    actorName: string | null;
    createdAt: string;
}

export interface ApplicantDetailPageData {
    id: string;
    challengeId: string;
    studentId: string;
    status: ApplicationStatus;
    motivation: string;
    cvId: string | null;
    cvCopyName: string | null;
    retainConsent: boolean;
    appliedAt: string;
    shortlistedAt: string | null;
    submittedAt: string | null;
    decidedAt: string | null;
    statusReason: string | null;
    student: {
        id: string;
        fullName: string;
        email: string | null;
        phone: string | null;
        aiScoreVisible: boolean;
    };
    snapshot: ParsedProfileSnapshot;
    workScore: number | null;
    rank: number | null;
    statusHistory: ApplicantStatusHistoryItem[];
    submissions: ApplicantSubmissionVersion[];
    submissionsRestrictedMessage: string | null;
    explain: SerializedMatchExplain;
    challenge: ChallengeApplicantContext;
    canWrite: boolean;
    aiEnabled: boolean;
}

export function fitScoreLabel(score: number): string {
    if (score >= 80) return "Rất phù hợp";
    if (score >= 60) return "Phù hợp";
    if (score >= 40) return "Cần bổ sung";
    return "Ít phù hợp";
}

export function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function asStr(v: unknown): string | null {
    return typeof v === "string" && v.trim().length > 0 ? v : null;
}

function asNum(v: unknown): number | null {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

export function parseProfileSnapshot(raw: unknown): ParsedProfileSnapshot {
    const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const rawSkills = Array.isArray(obj.skills) ? obj.skills : [];
    const rawProjects = Array.isArray(obj.projects) ? obj.projects : [];

    const skills: SnapshotSkill[] = rawSkills
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
        .map((s) => ({
            skillId: String(s.skillId ?? ""),
            name: String(s.name ?? "Kỹ năng"),
            slug: asStr(s.slug) ?? undefined,
            category: asStr(s.category) ?? undefined,
            level: Number(s.level ?? 1),
            evidenceUrl: asStr(s.evidenceUrl),
        }))
        .filter((s) => s.skillId.length > 0 || s.name.length > 0);

    const projects: SnapshotProject[] = rawProjects
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
        .map((p, idx) => ({
            id: String(p.id ?? `proj-${idx}`),
            kind: (p.kind === "CERTIFICATE" || p.kind === "EXPERIENCE" ? p.kind : "PROJECT") as ProjectKind,
            title: String(p.title ?? "Dự án"),
            description: String(p.description ?? ""),
            url: asStr(p.url),
            issuer: asStr(p.issuer),
            skillIds: Array.isArray(p.skillIds) ? p.skillIds.map(String) : [],
            startedAt: asStr(p.startedAt),
            endedAt: asStr(p.endedAt),
        }));

    return {
        studentId: asStr(obj.studentId),
        fullName: asStr(obj.fullName),
        studentCode: asStr(obj.studentCode),
        schoolName: asStr(obj.schoolName),
        facultyName: asStr(obj.facultyName),
        majorId: asStr(obj.majorId),
        majorName: asStr(obj.majorName),
        yearOfStudy: asNum(obj.yearOfStudy),
        gpa: asNum(obj.gpa),
        headline: asStr(obj.headline),
        bio: asStr(obj.bio),
        goal: asStr(obj.goal),
        hoursPerWeek: asNum(obj.hoursPerWeek),
        preferredLocation: asStr(obj.preferredLocation),
        openToRemote: Boolean(obj.openToRemote),
        githubUrl: asStr(obj.githubUrl),
        linkedinUrl: asStr(obj.linkedinUrl),
        completeness: asNum(obj.completeness),
        verifiedAt: asStr(obj.verifiedAt),
        skills,
        projects,
    };
}

/** Tính số kỹ năng của bài toán mà ứng viên có trong hồ sơ (khách quan, không phụ thuộc điểm AI). */
export function computeSkillMatchSummary(
    challengeSkills: ChallengeSkillSummary[],
    studentSkills: SnapshotSkill[],
): { matchedNames: string[]; missingRequiredNames: string[]; requiredTotal: number; requiredMatched: number } {
    const owned = new Set(studentSkills.map((s) => s.skillId));
    const matchedNames: string[] = [];
    const missingRequiredNames: string[] = [];
    let requiredTotal = 0;
    let requiredMatched = 0;

    for (const cs of challengeSkills) {
        const has = owned.has(cs.skillId);
        if (cs.kind === "REQUIRED") {
            requiredTotal += 1;
            if (has) requiredMatched += 1;
            else missingRequiredNames.push(cs.name);
        }
        if (has) matchedNames.push(cs.name);
    }

    return { matchedNames, missingRequiredNames, requiredTotal, requiredMatched };
}

function normalizeVietnamese(s: string): string {
    return s
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

const AI_ONLY_REASON_PATTERNS = [
    /^(?:do\s+|vi\s+|boi\s+vi\s+)?diem\s*(?:so\s*)?(?:ai|goi\s*y|phu\s*hop|tiem\s*nang)\s*(?:qua\s*|rat\s*|hoi\s*|bi\s*)?(?:thap|khong\s*cao|kem|chua\s*dat)$/,
    /^(?:do\s+|vi\s+)?ai\s*(?:cham\s*|danh\s*gia\s*)?(?:diem\s*)?(?:thap|khong\s*phu\s*hop|khong\s*dat)$/,
    /^(?:do\s+|vi\s+)?khong\s*dat\s*diem\s*ai$/,
];

/** Chặn ở form nếu lý do từ chối chỉ nhắc đến điểm AI thấp mà không nêu lý do chuyên môn cụ thể. */
export function isAiOnlyRejectReason(reason: string): boolean {
    const norm = normalizeVietnamese(reason);
    if (!norm) return false;
    return AI_ONLY_REASON_PATTERNS.some((re) => re.test(norm));
}

export function hasActiveAiScoreFilter(filters: ApplicantsFilterState): boolean {
    return (
        filters.fitMin !== null ||
        filters.fitMax !== null ||
        filters.potentialMin !== null ||
        filters.requiredMet
    );
}
