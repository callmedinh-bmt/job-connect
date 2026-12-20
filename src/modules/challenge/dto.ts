import { z } from "zod";
import { IP_OWNERSHIP, SKILL_KIND, WORK_MODES } from "../common/enums";

const date = z.coerce.date();
export const criterionInput = z.object({
    name: z.string().trim().min(2, "Tên tiêu chí tối thiểu 2 ký tự").max(120),
    description: z.string().trim().max(1000).default(""),
    category: z.string().trim().max(60).default("Chung"),
    weight: z.number().int("Trọng số phải là số nguyên").min(1).max(100),
});
export const skillRequirement = z.object({
    skillId: z.string().uuid(),
    kind: z.enum(SKILL_KIND),
    level: z.number().int().min(1).max(5),
});

export const challengeDraftSchema = z.object({
    title: z.string().trim().min(8, "Tiêu đề tối thiểu 8 ký tự").max(160),
    summary: z.string().trim().max(400),
    field: z.string().trim().min(2).max(80),
    position: z.string().trim().max(120),
    workMode: z.enum(WORK_MODES),
    location: z.string().trim().max(160),
    context: z.string().trim().max(5000),
    problem: z.string().trim().max(10000),
    requirements: z.string().trim().max(5000),
    deliverables: z.string().trim().max(5000),
    benefitType: z.string().trim().max(60),
    benefitMin: z.number().int().min(0).nullable(),
    benefitMax: z.number().int().min(0).nullable(),
    benefitsText: z.string().trim().max(3000),
    ipOwnership: z.enum(IP_OWNERSHIP),
    ipTermsText: z.string().trim().max(5000),
    estimatedHours: z.number().int().min(1).max(400),
    candidateSlots: z.number().int().min(1).max(500),
    positions: z.number().int().min(1).max(100),
    opensAt: date.nullable(),
    applyDeadline: date.nullable(),
    workStartsAt: date.nullable(),
    submitDeadline: date.nullable(),
    gpaFilterEnabled: z.boolean(),
    minGpa: z.number().min(0).max(4).nullable(),
    targetYears: z.array(z.number().int().min(1).max(8)).max(8),
    targetMajorIds: z.array(z.string().uuid()).max(30),
    hoursPerWeek: z.number().int().min(1).max(80).nullable(),
    skills: z.array(skillRequirement).max(30),
    criteria: z.array(criterionInput).max(8),
}).partial();
export type ChallengeDraftInput = z.infer<typeof challengeDraftSchema>;

export const reviewDecisionSchema = z.object({
    decision: z.enum(["APPROVE", "REQUEST_CHANGES", "REJECT"]),
    reason: z.string().trim().min(1, "Bắt buộc nhập lý do"),
    checklist: z.record(z.string(), z.boolean()).default({}),
    sectionComments: z.record(z.string(), z.string()).default({}),
});
export type ReviewDecisionInput = z.infer<typeof reviewDecisionSchema>;

export const publicFilterSchema = z.object({
    q: z.string().trim().max(100).optional(),
    field: z.string().optional(),
    skillIds: z.array(z.string().uuid()).optional(),
    workMode: z.enum(WORK_MODES).optional(),
    location: z.string().optional(),
    benefitMin: z.coerce.number().int().optional(),
    deadlineBefore: z.coerce.date().optional(),
    maxHours: z.coerce.number().int().optional(),
    minFit: z.coerce.number().int().min(0).max(100).optional(),
    sort: z.enum(["newest", "deadline", "fit", "benefit"]).default("newest"),
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(12),
});
export type PublicFilter = z.infer<typeof publicFilterSchema>;
