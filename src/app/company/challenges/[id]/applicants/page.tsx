import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { asc } from "drizzle-orm";
import { ApplicantsManagerView } from "@/components/applicants/applicants-manager-view";
import {
    parseProfileSnapshot,
    type ApplicantItem,
    type ApplicantSortKey,
    type ApplicantsFilterState,
    type ChallengeApplicantContext,
} from "@/components/applicants/types";
import { ForbiddenState } from "@/components/shared/forbidden-state";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { applicantFilterSchema } from "@/modules/application/dto";
import { countHoldingSlots, listApplicants } from "@/modules/application/queries";
import { getChallengeDetail } from "@/modules/challenge/queries";
import type { ApplicationStatus, ChallengeStatus, SkillKind } from "@/modules/common/enums";
import { AppError } from "@/modules/common/errors";
import { distribution, isAiMatchEnabled } from "@/modules/matching/queries";

interface PageProps {
    params: Promise<{ id: string }>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstStr(val: string | string[] | undefined): string | undefined {
    if (typeof val === "string") return val;
    if (Array.isArray(val)) return val[0];
    return undefined;
}

function allStrs(val: string | string[] | undefined): string[] {
    if (!val) return [];
    const list = Array.isArray(val) ? val : [val];
    return list.flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean);
}

function toIso(val: unknown): string | null {
    if (!val) return null;
    const d = val instanceof Date ? val : new Date(String(val));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { id } = await params;
    const actor = await requirePageActor("COMPANY");
    try {
        const detail = await getChallengeDetail(actor, id);
        return { title: `Ứng viên — ${String(detail.title ?? "Bài toán")} | Doanh nghiệp` };
    } catch {
        return { title: "Quản lý ứng viên | Doanh nghiệp" };
    }
}

export default async function CompanyChallengeApplicantsPage({ params, searchParams }: PageProps) {
    const [actor, { id }, sp] = await Promise.all([requirePageActor("COMPANY"), params, searchParams]);

    let detail: Record<string, unknown>;
    try {
        detail = await getChallengeDetail(actor, id);
    } catch (err) {
        if (err instanceof AppError && err.code === "NOT_FOUND") notFound();
        if (err instanceof AppError && err.code === "FORBIDDEN") {
            return <ForbiddenState requiredRole="Doanh nghiệp" homeHref="/company/challenges" />;
        }
        throw err;
    }

    const companyId = String(detail.companyId ?? "");
    const membership = actor.memberships.find((m) => m.companyId === companyId);
    if (!membership) {
        return <ForbiddenState requiredRole="Doanh nghiệp" homeHref="/company/challenges" />;
    }

    const canWrite = membership.role === "OWNER" || membership.role === "RECRUITER";
    const gpaFilterEnabled = Boolean(detail.gpaFilterEnabled);
    const aiEnabled = await isAiMatchEnabled();

    const rawSkillIds = allStrs(sp.skillIds);
    const rawFilterInput: Record<string, unknown> = {
        q: firstStr(sp.q),
        status: firstStr(sp.status),
        majorId: firstStr(sp.majorId),
        skillIds: rawSkillIds.length > 0 ? rawSkillIds : undefined,
        minGpa: gpaFilterEnabled ? firstStr(sp.minGpa) : undefined,
        fitMin: aiEnabled ? firstStr(sp.fitMin) : undefined,
        fitMax: aiEnabled ? firstStr(sp.fitMax) : undefined,
        potentialMin: aiEnabled ? firstStr(sp.potentialMin) : undefined,
        workScoreMin: firstStr(sp.workScoreMin),
        requiredMet: aiEnabled && firstStr(sp.requiredMet) === "true" ? true : undefined,
        hasEvidence: firstStr(sp.hasEvidence) === "true" ? true : undefined,
        hasPrevious: firstStr(sp.hasPrevious) === "true" ? true : undefined,
        sort: firstStr(sp.sort) ?? "applied",
        cursor: firstStr(sp.cursor),
        limit: firstStr(sp.limit) ?? 25,
    };

    const parsedFilter = applicantFilterSchema.safeParse(rawFilterInput);
    const effectiveFilter = parsedFilter.success
        ? parsedFilter.data
        : applicantFilterSchema.parse({ sort: "applied", limit: 25 });

    // Nếu AI bị tắt hoặc GPA bị tắt thì không sắp theo tiêu chí tương ứng.
    let safeSort: ApplicantSortKey = effectiveFilter.sort;
    if (!aiEnabled && (safeSort === "fit" || safeSort === "potential")) safeSort = "applied";
    if (!gpaFilterEnabled && safeSort === "gpa") safeSort = "applied";

    const queryFilter = { ...effectiveFilter, sort: safeSort };

    const [pageData, distData, holdingSlots, majorRows, skillRows] = await Promise.all([
        listApplicants(actor, id, queryFilter),
        distribution(actor, id),
        countHoldingSlots(id),
        db
            .select({ id: schema.majors.id, name: schema.majors.name })
            .from(schema.majors)
            .orderBy(asc(schema.majors.name)),
        db
            .select({ id: schema.skills.id, name: schema.skills.name })
            .from(schema.skills)
            .orderBy(asc(schema.skills.name))
            .limit(80),
    ]);

    const candidateSlots = Number(detail.candidateSlots ?? 0);
    const challengeSkills = ((detail.skills as Record<string, unknown>[]) ?? []).map((s) => ({
        skillId: String(s.skillId),
        name: String(s.name),
        kind: (s.kind === "PREFERRED" ? "PREFERRED" : "REQUIRED") as SkillKind,
        level: Number(s.level ?? 3),
    }));

    const challengeContext: ChallengeApplicantContext = {
        id,
        title: String(detail.title ?? "Bài toán"),
        status: detail.status as ChallengeStatus,
        candidateSlots,
        holdingSlots,
        slotsLeft: Math.max(0, candidateSlots - holdingSlots),
        gpaFilterEnabled,
        minGpa: detail.minGpa != null ? Number(detail.minGpa) : null,
        skills: challengeSkills,
    };

    const items: ApplicantItem[] = pageData.items.map((raw) => {
        const st = (raw.student as Record<string, unknown>) ?? {};
        return {
            id: String(raw.id),
            challengeId: String(raw.challengeId),
            studentId: String(raw.studentId),
            status: raw.status as ApplicationStatus,
            motivation: String(raw.motivation ?? ""),
            cvId: raw.cvId ? String(raw.cvId) : null,
            cvCopyName: raw.cvCopyName ? String(raw.cvCopyName) : null,
            appliedAt: toIso(raw.appliedAt) ?? new Date().toISOString(),
            shortlistedAt: toIso(raw.shortlistedAt),
            submittedAt: toIso(raw.submittedAt),
            decidedAt: toIso(raw.decidedAt),
            statusReason: raw.statusReason ? String(raw.statusReason) : null,
            student: {
                id: String(st.id ?? raw.studentId),
                fullName: String(st.fullName ?? "Sinh viên"),
                studentCode: st.studentCode ? String(st.studentCode) : null,
                majorId: st.majorId ? String(st.majorId) : null,
                majorName: st.majorName ? String(st.majorName) : null,
                yearOfStudy: st.yearOfStudy != null ? Number(st.yearOfStudy) : null,
                gpa: st.gpa != null ? Number(st.gpa) : null,
                email: st.email ? String(st.email) : null,
                phone: st.phone ? String(st.phone) : null,
                aiScoreVisible: Boolean(st.aiScoreVisible),
            },
            fitScore: raw.fitScore != null ? Number(raw.fitScore) : null,
            potentialScore: raw.potentialScore != null ? Number(raw.potentialScore) : null,
            workScore: raw.workScore != null ? Number(raw.workScore) : null,
            rank: raw.rank != null ? Number(raw.rank) : null,
            snapshot: parseProfileSnapshot(raw.profileSnapshot),
        };
    });

    // Đưa kỹ năng của bài toán lên đầu danh sách lọc kỹ năng để doanh nghiệp chọn nhanh.
    const challengeSkillSet = new Set(challengeSkills.map((s) => s.skillId));
    const orderedSkills = [
        ...challengeSkills.map((s) => ({ id: s.skillId, name: s.name })),
        ...skillRows.filter((s) => !challengeSkillSet.has(s.id)),
    ];

    const filtersState: ApplicantsFilterState = {
        q: queryFilter.q ?? "",
        status: queryFilter.status ?? "",
        majorId: queryFilter.majorId ?? "",
        skillIds: queryFilter.skillIds ?? [],
        minGpa: queryFilter.minGpa !== undefined ? String(queryFilter.minGpa) : "",
        fitMin: queryFilter.fitMin ?? null,
        fitMax: queryFilter.fitMax ?? null,
        potentialMin: queryFilter.potentialMin ?? null,
        workScoreMin: queryFilter.workScoreMin ?? null,
        requiredMet: Boolean(queryFilter.requiredMet),
        hasEvidence: Boolean(queryFilter.hasEvidence),
        hasPrevious: Boolean(queryFilter.hasPrevious),
        sort: safeSort,
    };

    return (
        <ApplicantsManagerView
            challenge={challengeContext}
            items={items}
            nextCursor={pageData.nextCursor}
            distribution={distData}
            filters={filtersState}
            majors={majorRows}
            skills={orderedSkills}
            canWrite={canWrite}
            aiEnabled={aiEnabled}
        />
    );
}
