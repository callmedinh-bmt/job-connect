import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { ChallengeWizard } from "@/components/company-challenge/challenge-wizard";
import {
    createDefaultDraft,
    type CatalogMajor,
    type CatalogSkill,
    type ChallengeFormDraft,
} from "@/components/company-challenge/types";
import { ForbiddenState } from "@/components/shared/forbidden-state";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { getChallengeDetail } from "@/modules/challenge/queries";
import type { IpOwnership, SkillKind, WorkMode } from "@/modules/common/enums";
import { getSetting } from "@/modules/common/settings";

export const metadata: Metadata = {
    title: "Tạo bài toán mới | Doanh nghiệp",
};

interface PageProps {
    searchParams: Promise<{ from?: string }>;
}

export default async function NewCompanyChallengePage({ searchParams }: PageProps) {
    const [actor, sp] = await Promise.all([requirePageActor("COMPANY"), searchParams]);

    const writableMembership = actor.memberships.find((m) => m.role === "OWNER" || m.role === "RECRUITER");
    if (!writableMembership) {
        return (
            <ForbiddenState
                message="Vai trò người chấm không có quyền tạo bài toán mới. Vui lòng liên hệ quản trị viên doanh nghiệp."
                homeHref="/company/challenges"
            />
        );
    }

    const [companyRows, skillRows, majorRows, maxEstimatedHours] = await Promise.all([
        db
            .select({ name: schema.companies.name })
            .from(schema.companies)
            .where(eq(schema.companies.id, writableMembership.companyId))
            .limit(1),
        db
            .select({
                id: schema.skills.id,
                name: schema.skills.name,
                slug: schema.skills.slug,
                category: schema.skills.category,
            })
            .from(schema.skills)
            .orderBy(asc(schema.skills.category), asc(schema.skills.name)),
        db
            .select({
                id: schema.majors.id,
                name: schema.majors.name,
                code: schema.majors.code,
                facultyName: schema.faculties.name,
            })
            .from(schema.majors)
            .innerJoin(schema.faculties, eq(schema.majors.facultyId, schema.faculties.id))
            .orderBy(asc(schema.majors.name)),
        getSetting("challenge.maxEstimatedHours"),
    ]);

    const companyName = companyRows[0]?.name ?? "Doanh nghiệp";
    const skillsCatalog: CatalogSkill[] = skillRows;
    const majorsCatalog: CatalogMajor[] = majorRows;

    let initialDraft: ChallengeFormDraft = createDefaultDraft();
    let clonedFromTitle: string | null = null;

    if (sp.from) {
        try {
            const source = await getChallengeDetail(actor, sp.from);
            const belongsToCompany = actor.memberships.some((m) => m.companyId === String(source.companyId));
            if (belongsToCompany) {
                clonedFromTitle = String(source.title ?? "");
                const sourceSkills = (source.skills as { skillId: string; kind: SkillKind; level: number }[]) ?? [];
                const sourceCriteria =
                    (source.criteria as {
                        id: string;
                        name: string;
                        description: string;
                        category: string;
                        weight: number;
                    }[]) ?? [];

                initialDraft = {
                    title: `${clonedFromTitle} (bản sao)`,
                    summary: String(source.summary ?? ""),
                    field: String(source.field ?? "Công nghệ thông tin"),
                    position: String(source.position ?? ""),
                    workMode: (source.workMode as WorkMode) ?? "HYBRID",
                    location: String(source.location ?? ""),
                    context: String(source.context ?? ""),
                    problem: String(source.problem ?? ""),
                    requirements: String(source.requirements ?? ""),
                    deliverables: String(source.deliverables ?? ""),
                    benefitType: String(source.benefitType ?? "Trợ cấp"),
                    benefitMin: source.benefitMin != null ? String(source.benefitMin) : "",
                    benefitMax: source.benefitMax != null ? String(source.benefitMax) : "",
                    benefitsText: String(source.benefitsText ?? ""),
                    ipOwnership: (source.ipOwnership as IpOwnership) ?? "STUDENT",
                    ipTermsText: String(source.ipTermsText ?? ""),
                    estimatedHours: String(source.estimatedHours ?? 8),
                    candidateSlots: String(source.candidateSlots ?? 10),
                    positions: String(source.positions ?? 1),
                    opensAt: "",
                    applyDeadline: "",
                    workStartsAt: "",
                    submitDeadline: "",
                    gpaFilterEnabled: Boolean(source.gpaFilterEnabled),
                    minGpa: source.minGpa != null ? String(source.minGpa) : "",
                    targetYears: Array.isArray(source.targetYears) ? (source.targetYears as number[]) : [],
                    targetMajorIds: Array.isArray(source.targetMajorIds) ? (source.targetMajorIds as string[]) : [],
                    hoursPerWeek: source.hoursPerWeek != null ? String(source.hoursPerWeek) : "",
                    skills: sourceSkills.map((s) => ({
                        skillId: s.skillId,
                        kind: s.kind,
                        level: s.level,
                    })),
                    criteria:
                        sourceCriteria.length > 0
                            ? sourceCriteria.map((c, idx) => ({
                                  id: `clone-crit-${idx + 1}`,
                                  name: c.name,
                                  description: c.description ?? "",
                                  category: c.category ?? "Chung",
                                  weight: c.weight,
                              }))
                            : initialDraft.criteria,
                };
            }
        } catch {
            // Nếu ?from không hợp lệ thì dùng form trống mặc định
        }
    }

    return (
        <ChallengeWizard
            mode="create"
            initialDraft={initialDraft}
            companyName={companyName}
            skillsCatalog={skillsCatalog}
            majorsCatalog={majorsCatalog}
            maxEstimatedHours={maxEstimatedHours}
            clonedFromTitle={clonedFromTitle}
        />
    );
}
