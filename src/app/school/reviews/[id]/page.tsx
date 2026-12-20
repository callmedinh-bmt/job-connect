import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { getChallengeDetail } from "@/modules/challenge/queries";
import { AppError } from "@/modules/common/errors";
import type { IpOwnership, WorkMode } from "@/modules/common/enums";
import { getSetting } from "@/modules/common/settings";
import { sanitizeChallengeHtml } from "@/components/challenge/sanitize";
import {
    ReviewDetailView,
    type ReviewChallengeDetail,
    type ReviewHistoryEntry,
} from "@/components/school/review/review-detail-view";
import type { DiffSnapshot } from "@/components/school/review/version-diff";

interface PageProps {
    params: Promise<{ id: string }>;
}

export default async function SchoolReviewDetailPage({ params }: PageProps) {
    const [actor, { id }] = await Promise.all([requirePageActor("SCHOOL"), params]);

    let detail: Record<string, unknown>;
    try {
        detail = await getChallengeDetail(actor, id);
    } catch (err) {
        if (err instanceof AppError && err.code === "NOT_FOUND") {
            notFound();
        }
        throw err;
    }

    const [maxEstimatedHours, snapshots, reviewRows] = await Promise.all([
        getSetting("challenge.maxEstimatedHours"),
        db
            .select({
                version: schema.challengeSnapshots.version,
                data: schema.challengeSnapshots.data,
                createdAt: schema.challengeSnapshots.createdAt,
            })
            .from(schema.challengeSnapshots)
            .where(eq(schema.challengeSnapshots.challengeId, id))
            .orderBy(desc(schema.challengeSnapshots.version))
            .limit(5),
        db
            .select({
                id: schema.challengeReviews.id,
                reviewerName: schema.users.name,
                decision: schema.challengeReviews.decision,
                reason: schema.challengeReviews.reason,
                checklist: schema.challengeReviews.checklist,
                sectionComments: schema.challengeReviews.sectionComments,
                version: schema.challengeReviews.version,
                createdAt: schema.challengeReviews.createdAt,
            })
            .from(schema.challengeReviews)
            .innerJoin(schema.users, eq(schema.challengeReviews.reviewerId, schema.users.id))
            .where(eq(schema.challengeReviews.challengeId, id))
            .orderBy(desc(schema.challengeReviews.createdAt)),
    ]);

    const d = detail as {
        id: string;
        status: string;
        version: number;
        title: string;
        summary: string;
        field: string;
        position: string;
        workMode: WorkMode;
        location: string;
        context: string;
        problem: string;
        requirements: string;
        deliverables: string;
        benefitType: string;
        benefitMin: number | null;
        benefitMax: number | null;
        benefitsText: string;
        ipOwnership: IpOwnership;
        ipTermsText: string;
        estimatedHours: number;
        candidateSlots: number;
        positions: number;
        opensAt: Date | null;
        applyDeadline: Date | null;
        workStartsAt: Date | null;
        submitDeadline: Date | null;
        resultsDueAt: Date | null;
        gpaFilterEnabled: boolean;
        minGpa: string | null;
        targetYears: number[];
        hoursPerWeek: number | null;
        criteriaLockedAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
        company: {
            id: string;
            name: string;
            industry: string;
            size: string;
            status: string;
        };
        skills: { id: string; skillId: string; name: string; kind: string; level: number }[];
        criteria: { id: string; position: number; name: string; description: string; category: string; weight: number }[];
        attachments: { id: string; fileName: string; mime: string; size: number }[];
    };

    const challenge: ReviewChallengeDetail = {
        id: d.id,
        status: d.status,
        version: d.version,
        title: d.title,
        summary: d.summary,
        field: d.field,
        position: d.position,
        workMode: d.workMode,
        location: d.location,
        contextHtml: sanitizeChallengeHtml(d.context),
        problemHtml: sanitizeChallengeHtml(d.problem),
        requirementsHtml: sanitizeChallengeHtml(d.requirements),
        deliverablesHtml: sanitizeChallengeHtml(d.deliverables),
        benefitType: d.benefitType,
        benefitMin: d.benefitMin,
        benefitMax: d.benefitMax,
        benefitsHtml: sanitizeChallengeHtml(d.benefitsText),
        ipOwnership: d.ipOwnership,
        ipTermsHtml: sanitizeChallengeHtml(d.ipTermsText),
        estimatedHours: d.estimatedHours,
        candidateSlots: d.candidateSlots,
        positions: d.positions,
        opensAt: d.opensAt ? d.opensAt.toISOString() : null,
        applyDeadline: d.applyDeadline ? d.applyDeadline.toISOString() : null,
        workStartsAt: d.workStartsAt ? d.workStartsAt.toISOString() : null,
        submitDeadline: d.submitDeadline ? d.submitDeadline.toISOString() : null,
        resultsDueAt: d.resultsDueAt ? d.resultsDueAt.toISOString() : null,
        gpaFilterEnabled: d.gpaFilterEnabled,
        minGpa: d.minGpa,
        targetYears: d.targetYears ?? [],
        hoursPerWeek: d.hoursPerWeek,
        criteriaLockedAt: d.criteriaLockedAt ? d.criteriaLockedAt.toISOString() : null,
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
        company: d.company,
        skills: d.skills,
        criteria: d.criteria.map((c) => ({
            id: c.id,
            position: c.position,
            name: c.name,
            description: c.description,
            category: c.category,
            weight: c.weight,
        })),
        attachments: d.attachments.map((a) => ({ ...a, createdAt: d.createdAt.toISOString() })),
    };

    const currentSnapshot: DiffSnapshot = snapshots[0]
        ? {
              version: snapshots[0].version,
              createdAt: snapshots[0].createdAt.toISOString(),
              data: snapshots[0].data,
          }
        : {
              version: d.version,
              createdAt: d.updatedAt.toISOString(),
              data: {
                  title: d.title,
                  summary: d.summary,
                  field: d.field,
                  position: d.position,
                  workMode: d.workMode,
                  location: d.location,
                  context: d.context,
                  problem: d.problem,
                  requirements: d.requirements,
                  deliverables: d.deliverables,
                  benefitType: d.benefitType,
                  benefitMin: d.benefitMin,
                  benefitMax: d.benefitMax,
                  benefitsText: d.benefitsText,
                  ipOwnership: d.ipOwnership,
                  ipTermsText: d.ipTermsText,
                  estimatedHours: d.estimatedHours,
                  candidateSlots: d.candidateSlots,
                  positions: d.positions,
                  applyDeadline: d.applyDeadline ? d.applyDeadline.toISOString() : null,
                  submitDeadline: d.submitDeadline ? d.submitDeadline.toISOString() : null,
                  criteria: d.criteria,
              },
          };

    const previousSnapshot: DiffSnapshot | null = snapshots[1]
        ? {
              version: snapshots[1].version,
              createdAt: snapshots[1].createdAt.toISOString(),
              data: snapshots[1].data,
          }
        : null;

    const reviews: ReviewHistoryEntry[] = reviewRows.map((r) => ({
        id: r.id,
        reviewerName: r.reviewerName,
        decision: r.decision,
        reason: r.reason,
        checklist: r.checklist ?? {},
        sectionComments: r.sectionComments ?? {},
        version: r.version,
        createdAt: r.createdAt.toISOString(),
    }));

    return (
        <ReviewDetailView
            challenge={challenge}
            maxEstimatedHours={maxEstimatedHours}
            previousSnapshot={previousSnapshot}
            currentSnapshot={currentSnapshot}
            reviews={reviews}
        />
    );
}
