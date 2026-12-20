import type { ProjectKind } from "@/modules/common/enums";
import type { CompletenessBreakdown } from "@/modules/student/completeness";

export interface StudentSkillItem {
    id: string;
    skillId: string;
    name: string;
    slug: string;
    category: string;
    level: number;
    evidenceUrl: string | null;
}

export interface StudentProjectItem {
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

export interface StudentCvItem {
    id: string;
    label: string;
    fileName: string;
    mime: string;
    size: number;
    isDefault: boolean;
    createdAt: string;
}

export interface StudentProfileData {
    id: string;
    userId: string;
    name: string;
    email: string;
    schoolId: string | null;
    schoolName: string | null;
    facultyId: string | null;
    facultyName: string | null;
    majorId: string | null;
    majorName: string | null;
    studentCode: string | null;
    yearOfStudy: number | null;
    gpa: string | null;
    phone: string | null;
    headline: string;
    bio: string;
    goal: string;
    hoursPerWeek: number | null;
    preferredLocation: string | null;
    openToRemote: boolean;
    githubUrl: string | null;
    linkedinUrl: string | null;
    verifiedAt: string | null;
    shareResultsEnabled: boolean;
    aiScoreVisible: boolean;
    completeness: number;
    updatedAt: string;
    skills: StudentSkillItem[];
    projects: StudentProjectItem[];
    cvs: StudentCvItem[];
    completenessBreakdown: CompletenessBreakdown;
}

export interface ProfileCatalogData {
    schools: { id: string; name: string; code: string }[];
    faculties: { id: string; schoolId: string; name: string; code: string }[];
    majors: { id: string; facultyId: string; name: string; code: string }[];
    skills: { id: string; name: string; slug: string; category: string }[];
}

export interface CompanyPreviewData {
    studentId: string;
    fullName: string;
    studentCode: string | null;
    schoolName: string | null;
    facultyName: string | null;
    majorName: string | null;
    yearOfStudy: number | null;
    gpa: string | null;
    headline: string;
    bio: string;
    goal: string;
    hoursPerWeek: number | null;
    preferredLocation: string | null;
    openToRemote: boolean;
    githubUrl: string | null;
    linkedinUrl: string | null;
    completeness: number;
    verifiedAt: string | null;
    skills: { skillId: string; name: string; category: string; level: number; evidenceUrl: string | null }[];
    projects: StudentProjectItem[];
    cvs: { id: string; label: string; fileName: string; isDefault: boolean }[];
    aiScoreVisible: boolean;
    shareResultsEnabled: boolean;
    previousResultsSummary: { count: number; averageScore: number | null } | null;
}

export const SKILL_LEVEL_LABELS: Record<number, string> = {
    1: "Mới làm quen",
    2: "Cơ bản",
    3: "Khá — làm được bài tập/dự án nhỏ",
    4: "Thành thạo — làm dự án thực tế",
    5: "Chuyên sâu",
};
