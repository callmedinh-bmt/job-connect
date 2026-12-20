/** Enum dùng chung cho DB, Zod và giao diện. Không import gì từ DB để client dùng được. */
export const USER_ROLES = ["STUDENT", "COMPANY", "SCHOOL"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUS = ["ACTIVE", "LOCKED"] as const;

export const COMPANY_STATUS = ["PENDING", "VERIFIED", "REJECTED", "SUSPENDED"] as const;
export type CompanyStatus = (typeof COMPANY_STATUS)[number];

export const MEMBER_ROLES = ["OWNER", "RECRUITER", "REVIEWER"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const CHALLENGE_STATUS = [
    "DRAFT", "PENDING_REVIEW", "CHANGES_REQUESTED", "REJECTED", "APPROVED", "OPEN",
    "SCREENING", "IN_PROGRESS", "GRADING", "CLOSED", "CANCELLED",
] as const;
export type ChallengeStatus = (typeof CHALLENGE_STATUS)[number];

export const APPLICATION_STATUS = [
    "APPLIED", "SHORTLISTED", "SUBMITTED", "GRADED", "INTERVIEW", "SELECTED",
    "NOT_SELECTED", "REJECTED", "FORFEITED", "WITHDRAWN",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUS)[number];

export const WORK_MODES = ["ONSITE", "REMOTE", "HYBRID"] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const IP_OWNERSHIP = ["STUDENT", "COMPANY", "SHARED"] as const;
export type IpOwnership = (typeof IP_OWNERSHIP)[number];

export const SKILL_KIND = ["REQUIRED", "PREFERRED"] as const;
export type SkillKind = (typeof SKILL_KIND)[number];

export const REVIEW_DECISION = ["APPROVE", "REQUEST_CHANGES", "REJECT"] as const;
export type ReviewDecision = (typeof REVIEW_DECISION)[number];

export const PROJECT_KIND = ["PROJECT", "CERTIFICATE", "EXPERIENCE"] as const;
export type ProjectKind = (typeof PROJECT_KIND)[number];

export const CONSENT_TYPE = ["DATA_PROCESSING", "RETAIN_PROFILE", "IP_TERMS", "SHARE_PREVIOUS_RESULTS", "AI_SCORE_VISIBLE"] as const;
export type ConsentType = (typeof CONSENT_TYPE)[number];

export const SUBMISSION_FILE_KIND = ["REPORT", "SOURCE", "OTHER"] as const;

export const APPEAL_STATUS = ["OPEN", "COMPANY_REPLIED", "RESOLVED_UPHELD", "RESOLVED_ADJUSTED"] as const;
export type AppealStatus = (typeof APPEAL_STATUS)[number];

export const INTERVIEW_STATUS = ["PROPOSED", "CONFIRMED", "RESCHEDULE_REQUESTED", "DONE", "CANCELLED"] as const;
export type InterviewStatus = (typeof INTERVIEW_STATUS)[number];

export const ASSIGNMENT_STATUS = ["PENDING", "DONE"] as const;

export const MATCH_KIND = ["LIVE", "SNAPSHOT"] as const;
export type MatchKind = (typeof MATCH_KIND)[number];

export const FEEDBACK_STATUS = ["OPEN", "REVIEWED"] as const;

export const REPORT_STATUS = ["OPEN", "RESOLVED", "DISMISSED"] as const;

export const EXPORT_STATUS = ["PENDING", "DONE", "FAILED"] as const;

export const NOTIFICATION_TYPE = [
    "CHALLENGE_SUBMITTED", "CHALLENGE_APPROVED", "CHALLENGE_CHANGES_REQUESTED", "CHALLENGE_REJECTED",
    "CHALLENGE_STATUS", "APPLICATION_RECEIVED", "APPLICATION_STATUS", "DEADLINE_REMINDER", "SUBMISSION_RECEIVED",
    "GRADING_ASSIGNED", "RESULT_PUBLISHED", "RESULT_OVERDUE", "APPEAL", "INTERVIEW", "COMPANY_VERIFICATION",
    "STUDENT_VERIFICATION", "EXPORT_READY", "AI_FEEDBACK", "RETENTION", "SYSTEM",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPE)[number];
