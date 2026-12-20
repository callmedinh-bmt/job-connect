import { createHash } from "node:crypto";
import type { InferSelectModel } from "drizzle-orm";
import type { schema } from "@/lib/db";
import { newId } from "@/lib/ids";
import type { ChallengeDraftInput } from "./dto";

export type ChallengeRow = InferSelectModel<typeof schema.challenges>;
export type ChallengeSkillRow = InferSelectModel<typeof schema.challengeSkills>;
export type ChallengeCriterionRow = InferSelectModel<typeof schema.challengeCriteria>;

export function computeContentHash(payload: Record<string, unknown>): string {
    return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export function buildChallengeInsertValues(
    companyId: string,
    actorId: string,
    input: ChallengeDraftInput,
    now: Date,
): typeof schema.challenges.$inferInsert & { id: string } {
    const id = newId();
    const title = input.title?.trim() || "Bài toán chưa đặt tiêu đề";
    const contentHash = computeContentHash({
        title,
        summary: input.summary ?? "",
        context: input.context ?? "",
        problem: input.problem ?? "",
        requirements: input.requirements ?? "",
        deliverables: input.deliverables ?? "",
        skills: input.skills ?? [],
    });

    return {
        id,
        companyId,
        createdBy: actorId,
        status: "DRAFT",
        title,
        summary: input.summary ?? "",
        field: input.field ?? "Công nghệ thông tin",
        position: input.position ?? "",
        workMode: input.workMode ?? "HYBRID",
        location: input.location ?? "",
        context: input.context ?? "",
        problem: input.problem ?? "",
        requirements: input.requirements ?? "",
        deliverables: input.deliverables ?? "",
        benefitType: input.benefitType ?? "Trợ cấp",
        benefitMin: input.benefitMin ?? null,
        benefitMax: input.benefitMax ?? null,
        benefitsText: input.benefitsText ?? "",
        ipOwnership: input.ipOwnership ?? "STUDENT",
        ipTermsText: input.ipTermsText ?? "",
        estimatedHours: input.estimatedHours ?? 8,
        candidateSlots: input.candidateSlots ?? 10,
        positions: input.positions ?? 1,
        opensAt: input.opensAt ?? null,
        applyDeadline: input.applyDeadline ?? null,
        workStartsAt: input.workStartsAt ?? null,
        submitDeadline: input.submitDeadline ?? null,
        gpaFilterEnabled: input.gpaFilterEnabled ?? false,
        minGpa: input.minGpa != null ? String(input.minGpa) : null,
        targetYears: input.targetYears ?? [],
        targetMajorIds: input.targetMajorIds ?? [],
        hoursPerWeek: input.hoursPerWeek ?? null,
        contentHash,
        version: 1,
        createdAt: now,
        updatedAt: now,
    };
}

export function buildChallengeUpdateValues(
    current: ChallengeRow,
    input: ChallengeDraftInput,
    now: Date,
): Partial<typeof schema.challenges.$inferInsert> {
    const patch: Partial<typeof schema.challenges.$inferInsert> = {
        version: current.version + 1,
        updatedAt: now,
    };

    const directFields = [
        "title", "summary", "field", "position", "workMode", "location",
        "context", "problem", "requirements", "deliverables",
        "benefitType", "benefitMin", "benefitMax", "benefitsText",
        "ipOwnership", "ipTermsText", "estimatedHours", "candidateSlots", "positions",
        "opensAt", "applyDeadline", "workStartsAt", "submitDeadline",
        "gpaFilterEnabled", "targetYears", "targetMajorIds", "hoursPerWeek",
    ] as const;

    for (const key of directFields) {
        if (input[key] !== undefined) {
            (patch as Record<string, unknown>)[key] = input[key];
        }
    }
    if (input.minGpa !== undefined) {
        patch.minGpa = input.minGpa === null ? null : String(input.minGpa);
    }

    patch.contentHash = computeContentHash({
        title: patch.title ?? current.title,
        summary: patch.summary ?? current.summary,
        context: patch.context ?? current.context,
        problem: patch.problem ?? current.problem,
        requirements: patch.requirements ?? current.requirements,
        deliverables: patch.deliverables ?? current.deliverables,
    });

    return patch;
}

export function challengeRowToDraftInput(
    ch: ChallengeRow,
    skills: ChallengeSkillRow[],
    criteria: ChallengeCriterionRow[],
): ChallengeDraftInput {
    return {
        title: ch.title,
        summary: ch.summary,
        field: ch.field,
        position: ch.position,
        workMode: ch.workMode,
        location: ch.location,
        context: ch.context,
        problem: ch.problem,
        requirements: ch.requirements,
        deliverables: ch.deliverables,
        benefitType: ch.benefitType,
        benefitMin: ch.benefitMin,
        benefitMax: ch.benefitMax,
        benefitsText: ch.benefitsText,
        ipOwnership: ch.ipOwnership,
        ipTermsText: ch.ipTermsText,
        estimatedHours: ch.estimatedHours,
        candidateSlots: ch.candidateSlots,
        positions: ch.positions,
        opensAt: ch.opensAt,
        applyDeadline: ch.applyDeadline,
        workStartsAt: ch.workStartsAt,
        submitDeadline: ch.submitDeadline,
        gpaFilterEnabled: ch.gpaFilterEnabled,
        minGpa: ch.minGpa != null ? Number(ch.minGpa) : null,
        targetYears: ch.targetYears,
        targetMajorIds: ch.targetMajorIds,
        hoursPerWeek: ch.hoursPerWeek,
        skills: skills.map((s) => ({ skillId: s.skillId, kind: s.kind, level: s.level })),
        criteria: criteria.map((c) => ({
            name: c.name,
            description: c.description,
            category: c.category,
            weight: c.weight,
        })),
    };
}
