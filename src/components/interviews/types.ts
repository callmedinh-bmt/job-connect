import type { InterviewStatus } from "@/modules/common/enums";

export interface CompanyInterviewItem {
    id: string;
    applicationId: string;
    challengeId: string;
    challengeTitle: string;
    studentId: string;
    studentName: string;
    studentCode: string | null;
    scheduledAt: string;
    durationMinutes: number;
    location: string;
    status: InterviewStatus;
    studentNote: string | null;
    createdAt: string;
}

export interface InterviewEligibleCandidate {
    applicationId: string;
    studentName: string;
    studentCode: string | null;
    totalScore: number | null;
}
