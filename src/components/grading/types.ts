import type { AppealStatus, ApplicationStatus, ChallengeStatus, InterviewStatus, MemberRole } from "@/modules/common/enums";

export interface ChallengeNavContext {
    id: string;
    title: string;
    status: ChallengeStatus;
    positions: number;
    submitDeadline: string | null;
    resultsDueAt: string | null;
    resultsPublishedAt: string | null;
    stats: {
        applicationsCount: number;
        pendingGradingCount: number;
        interviewsCount: number;
    };
}

export interface GradingCriterionItem {
    id: string;
    name: string;
    description: string;
    category: string;
    weight: number;
    position: number;
}

export interface EligibleGraderItem {
    userId: string;
    name: string;
    email: string;
    role: MemberRole;
}

export interface AssignmentSummary {
    graderId: string;
    graderName: string;
    status: "PENDING" | "DONE";
    finishedAt: string | null;
}

export interface DisagreementInfo {
    criterionId: string;
    criterionName: string;
    diff: number;
}

export interface GradingListRow {
    applicationId: string;
    /** Mã ẩn danh dạng "Bài nộp #01" */
    anonymousCode: string;
    /** Null khi chính sách ẩn danh đang bật cho vai trò hiện tại */
    studentName: string | null;
    studentCode: string | null;
    status: ApplicationStatus;
    submittedAt: string | null;
    latestVersion: number;
    assignments: AssignmentSummary[];
    myAssignmentStatus: "PENDING" | "DONE" | null;
    totalScore: number | null;
    gradersCount: number;
    disagreements: DisagreementInfo[];
}

export interface SubmissionFileItem {
    id: string;
    fileName: string;
    size: number;
    kind: string;
}

export interface SubmissionVersionItem {
    version: number;
    submittedAt: string;
    isFinal: boolean;
    repoUrl: string | null;
    demoUrl: string | null;
    videoUrl: string | null;
    notes: string;
    files: SubmissionFileItem[];
}

export interface ScoreDraftItem {
    criterionId: string;
    score: number | null;
    comment: string;
}

export interface OtherGraderScoreSummary {
    graderId: string;
    graderName: string;
    status: "PENDING" | "DONE";
    scores: { criterionId: string; score: number; comment: string }[];
}

export interface GradingWorkspaceData {
    challenge: ChallengeNavContext;
    applicationId: string;
    anonymousCode: string;
    studentName: string | null;
    studentCode: string | null;
    anonymized: boolean;
    applicationStatus: ApplicationStatus;
    criteria: GradingCriterionItem[];
    versions: SubmissionVersionItem[];
    myAssignment: {
        status: "PENDING" | "DONE";
        finishedAt: string | null;
    } | null;
    myScores: ScoreDraftItem[];
    otherGraders: OtherGraderScoreSummary[];
    aggregatedTotal: number | null;
    disagreements: DisagreementInfo[];
    canEdit: boolean;
}

export interface RankingRowItem {
    applicationId: string;
    rank: number;
    total: number;
    perCriterion: Record<string, number>;
    submittedAt: string;
    studentName: string;
    studentCode: string | null;
    status: ApplicationStatus;
    gradersCount: number;
    feedback: string;
    disagreements: DisagreementInfo[];
    activeInterview: {
        id: string;
        status: InterviewStatus;
        scheduledAt: string;
    } | null;
}

export interface AppealRowItem {
    id: string;
    applicationId: string;
    studentName: string;
    studentCode: string | null;
    rank: number | null;
    total: number | null;
    reason: string;
    status: AppealStatus;
    companyReply: string | null;
    resolution: string | null;
    resolvedAt: string | null;
    createdAt: string;
}

export interface RankingPageData {
    challenge: ChallengeNavContext;
    criteria: GradingCriterionItem[];
    rows: RankingRowItem[];
    appeals: AppealRowItem[];
    pendingGradingCount: number;
    totalSubmittedCount: number;
    selectedCount: number;
    deadlineDays: number;
    canWrite: boolean;
    serverNowIso: string;
}

/** Chỉ cho phép mở liên kết https hợp lệ để tránh giao thức độc hại. */
export function isSafeHttpsUrl(value: string | null | undefined): value is string {
    if (!value) return false;
    try {
        const u = new URL(value.trim());
        return u.protocol === "https:";
    } catch {
        return false;
    }
}

export function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
