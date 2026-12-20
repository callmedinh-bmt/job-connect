import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { ArrowLeft, Lock01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { ChallengeWizard } from "@/components/company-challenge/challenge-wizard";
import {
    EDITABLE_STATUSES,
    toDateTimeLocalValue,
    type CatalogMajor,
    type CatalogSkill,
    type ChallengeFormDraft,
    type ChallengeReviewItem,
} from "@/components/company-challenge/types";
import { ForbiddenState } from "@/components/shared/forbidden-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { getChallengeDetail } from "@/modules/challenge/queries";
import type { ChallengeStatus, IpOwnership, ReviewDecision, SkillKind, WorkMode } from "@/modules/common/enums";
import { AppError } from "@/modules/common/errors";
import { getSetting } from "@/modules/common/settings";

export const metadata: Metadata = {
    title: "Chỉnh sửa bài toán | Doanh nghiệp",
};

interface PageProps {
    params: Promise<{ id: string }>;
}

export default async function EditCompanyChallengePage({ params }: PageProps) {
    const [actor, { id }] = await Promise.all([requirePageActor("COMPANY"), params]);

    let detail: Record<string, unknown>;
    try {
        detail = await getChallengeDetail(actor, id);
    } catch (err) {
        if (err instanceof AppError && err.code === "NOT_FOUND") {
            notFound();
        }
        throw err;
    }

    const companyId = String(detail.companyId ?? "");
    const membership = actor.memberships.find((m) => m.companyId === companyId);
    if (!membership) {
        notFound();
    }
    if (membership.role !== "OWNER" && membership.role !== "RECRUITER") {
        return (
            <ForbiddenState
                message="Vai trò người chấm không có quyền chỉnh sửa nội dung bài toán."
                homeHref={`/company/challenges/${id}`}
            />
        );
    }

    const status = detail.status as ChallengeStatus;
    if (!EDITABLE_STATUSES.has(status)) {
        return (
            <div className="mx-auto flex max-w-xl flex-col items-center gap-4 rounded-xl border border-secondary bg-primary px-6 py-12 text-center">
                <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-fg-quaternary">
                    <Lock01 className="size-6" aria-hidden="true" />
                </span>
                <div className="flex flex-col items-center gap-2">
                    <StatusBadge kind="challenge" status={status} size="sm" />
                    <h1 className="text-lg font-semibold text-primary">Bài toán hiện không thể chỉnh sửa</h1>
                    <p className="text-sm text-tertiary">
                        Chỉ bài toán ở trạng thái Bản nháp hoặc Cần chỉnh sửa mới được phép cập nhật nội dung. Bạn có thể nhân bản bài toán này thành một bản nháp mới nếu cần.
                    </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                    <Button href={`/company/challenges/${id}`} color="primary" size="md" iconLeading={<ArrowLeft data-icon className="size-4" />}>
                        Về trang quản lý bài toán
                    </Button>
                    <Link
                        href={`/company/challenges/new?from=${id}`}
                        className="text-sm font-semibold text-brand-secondary hover:underline"
                    >
                        Nhân bản thành bản nháp mới
                    </Link>
                </div>
            </div>
        );
    }

    const [skillRows, majorRows, maxEstimatedHours, reviewRows] = await Promise.all([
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
        db
            .select({
                id: schema.challengeReviews.id,
                decision: schema.challengeReviews.decision,
                reason: schema.challengeReviews.reason,
                checklist: schema.challengeReviews.checklist,
                sectionComments: schema.challengeReviews.sectionComments,
                version: schema.challengeReviews.version,
                createdAt: schema.challengeReviews.createdAt,
                reviewerName: schema.users.name,
            })
            .from(schema.challengeReviews)
            .innerJoin(schema.users, eq(schema.challengeReviews.reviewerId, schema.users.id))
            .where(eq(schema.challengeReviews.challengeId, id))
            .orderBy(desc(schema.challengeReviews.createdAt))
            .limit(1),
    ]);

    const company = detail.company as { name: string } | undefined;
    const rawSkills = (detail.skills as { skillId: string; kind: SkillKind; level: number }[]) ?? [];
    const rawCriteria =
        (detail.criteria as {
            id: string;
            name: string;
            description: string;
            category: string;
            weight: number;
        }[]) ?? [];

    const initialDraft: ChallengeFormDraft = {
        title: String(detail.title ?? ""),
        summary: String(detail.summary ?? ""),
        field: String(detail.field ?? "Công nghệ thông tin"),
        position: String(detail.position ?? ""),
        workMode: (detail.workMode as WorkMode) ?? "HYBRID",
        location: String(detail.location ?? ""),
        context: String(detail.context ?? ""),
        problem: String(detail.problem ?? ""),
        requirements: String(detail.requirements ?? ""),
        deliverables: String(detail.deliverables ?? ""),
        benefitType: String(detail.benefitType ?? "Trợ cấp"),
        benefitMin: detail.benefitMin != null ? String(detail.benefitMin) : "",
        benefitMax: detail.benefitMax != null ? String(detail.benefitMax) : "",
        benefitsText: String(detail.benefitsText ?? ""),
        ipOwnership: (detail.ipOwnership as IpOwnership) ?? "STUDENT",
        ipTermsText: String(detail.ipTermsText ?? ""),
        estimatedHours: String(detail.estimatedHours ?? 8),
        candidateSlots: String(detail.candidateSlots ?? 10),
        positions: String(detail.positions ?? 1),
        opensAt: toDateTimeLocalValue(
            detail.opensAt ? new Date(detail.opensAt as string | Date).toISOString() : null,
        ),
        applyDeadline: toDateTimeLocalValue(
            detail.applyDeadline ? new Date(detail.applyDeadline as string | Date).toISOString() : null,
        ),
        workStartsAt: toDateTimeLocalValue(
            detail.workStartsAt ? new Date(detail.workStartsAt as string | Date).toISOString() : null,
        ),
        submitDeadline: toDateTimeLocalValue(
            detail.submitDeadline ? new Date(detail.submitDeadline as string | Date).toISOString() : null,
        ),
        gpaFilterEnabled: Boolean(detail.gpaFilterEnabled),
        minGpa: detail.minGpa != null ? String(detail.minGpa) : "",
        targetYears: Array.isArray(detail.targetYears) ? (detail.targetYears as number[]) : [],
        targetMajorIds: Array.isArray(detail.targetMajorIds) ? (detail.targetMajorIds as string[]) : [],
        hoursPerWeek: detail.hoursPerWeek != null ? String(detail.hoursPerWeek) : "",
        skills: rawSkills.map((s) => ({
            skillId: s.skillId,
            kind: s.kind,
            level: s.level,
        })),
        criteria: rawCriteria.map((c) => ({
            id: c.id,
            name: c.name,
            description: c.description ?? "",
            category: c.category ?? "Chung",
            weight: c.weight,
        })),
    };

    const latestRevRow = reviewRows[0];
    const latestReview: ChallengeReviewItem | null = latestRevRow
        ? {
              id: latestRevRow.id,
              decision: latestRevRow.decision as ReviewDecision,
              reason: latestRevRow.reason,
              checklist: latestRevRow.checklist ?? {},
              sectionComments: latestRevRow.sectionComments ?? {},
              version: latestRevRow.version,
              reviewerName: latestRevRow.reviewerName,
              createdAt: latestRevRow.createdAt.toISOString(),
          }
        : null;

    const skillsCatalog: CatalogSkill[] = skillRows;
    const majorsCatalog: CatalogMajor[] = majorRows;

    return (
        <ChallengeWizard
            mode="edit"
            initialChallengeId={id}
            initialStatus={status}
            initialDraft={initialDraft}
            companyName={company?.name ?? "Doanh nghiệp"}
            skillsCatalog={skillsCatalog}
            majorsCatalog={majorsCatalog}
            maxEstimatedHours={maxEstimatedHours}
            criteriaLocked={Boolean(detail.criteriaLockedAt)}
            hasApplications={Number(detail.applicationsCount ?? 0) > 0}
            latestReview={latestReview}
        />
    );
}
