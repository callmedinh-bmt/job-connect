import type { ChallengeStatus, SkillKind, WorkMode } from "@/modules/common/enums";
import type { MatchComponents, MatchExplanation } from "@/modules/matching/schema";

export interface PublicSkillItem {
    skillId: string;
    name: string;
    slug: string;
    kind: SkillKind;
    level: number;
}

export interface PublicChallengeCardItem {
    id: string;
    companyId: string;
    status: ChallengeStatus;
    title: string;
    summary: string;
    field: string;
    position: string;
    workMode: WorkMode;
    location: string;
    benefitType: string;
    benefitMin: number | null;
    benefitMax: number | null;
    estimatedHours: number;
    candidateSlots: number;
    positions: number;
    applyDeadline: string | null;
    submitDeadline: string | null;
    createdAt: string;
    companyName: string;
    companySlug: string;
    companyLogoUrl: string | null;
    fitScore: number | null;
    skills: PublicSkillItem[];
    applicationsCount: number;
    bookmarked: boolean;
}

export interface ChallengeCriterionItem {
    id: string;
    position: number;
    name: string;
    description: string;
    category: string;
    weight: number;
}

export interface ChallengeAttachmentItem {
    id: string;
    fileName: string;
    mime: string;
    size: number;
    createdAt: string;
}

export interface ChallengeQuestionItem {
    id: string;
    question: string;
    answer: string | null;
    answeredAt: string | null;
    createdAt: string;
    askerName: string;
}

export interface ChallengeMatchData {
    fitScore: number;
    components: MatchComponents;
    explanation: MatchExplanation;
    computedAt: string;
}

export interface StudentCvOption {
    id: string;
    title: string;
    fileName: string;
    isDefault: boolean;
}

export interface StudentApplyEligibility {
    isVerified: boolean;
    completeness: number;
    minCompleteness: number;
    gpa: number | null;
    existingApplication: {
        id: string;
        status: string;
        appliedAt: string;
    } | null;
    cvs: StudentCvOption[];
    termsVersion: string;
}

export interface FilterSkillOption {
    id: string;
    name: string;
    category: string;
}

export function formatBenefitRange(benefitType: string, min: number | null, max: number | null): string {
    const fmt = (n: number) => `${n.toLocaleString("vi-VN")} ₫`;
    if (min != null && max != null && min !== max) return `${benefitType}: ${fmt(min)} – ${fmt(max)}`;
    if (min != null) return `${benefitType}: ${fmt(min)}`;
    if (max != null) return `${benefitType}: đến ${fmt(max)}`;
    return benefitType || "Thỏa thuận";
}

export function fitScoreLabel(score: number): string {
    if (score >= 80) return "Rất phù hợp";
    if (score >= 60) return "Phù hợp";
    if (score >= 40) return "Cần bổ sung";
    return "Ít phù hợp";
}
