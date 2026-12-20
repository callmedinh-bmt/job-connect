import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { getApplicationDetail } from "@/modules/application/queries";
import { AppError } from "@/modules/common/errors";
import { isAiMatchEnabled } from "@/modules/matching/queries";
import { listSubmissionVersions } from "@/modules/submission/service";
import type { ApplicationStatus, ChallengeStatus, IpOwnership, WorkMode } from "@/modules/common/enums";
import {
    ApplicationDetailView,
    type ApplicationDetailData,
} from "@/components/student-flow/application-detail-view";

interface PageProps {
    params: Promise<{ id: string }>;
}

interface RawDetail {
    id: string;
    challengeId: string;
    status: ApplicationStatus;
    motivation: string;
    cvId: string | null;
    cvCopyName: string | null;
    profileSnapshot: Record<string, unknown> | null;
    retainConsent: boolean;
    appliedAt: Date;
    shortlistedAt: Date | null;
    submittedAt: Date | null;
    decidedAt: Date | null;
    statusReason: string | null;
}

export default async function StudentApplicationDetailPage({ params }: PageProps) {
    const [actor, { id }] = await Promise.all([requirePageActor("STUDENT"), params]);

    let detail: RawDetail;
    try {
        detail = (await getApplicationDetail(actor, id)) as unknown as RawDetail;
    } catch (err) {
        if (err instanceof AppError && (err.code === "NOT_FOUND" || err.code === "FORBIDDEN")) {
            notFound();
        }
        throw err;
    }

    const [challengeRows, historyRows, consentRows, snapshotRows, resultRows, submissions, aiEnabled] =
        await Promise.all([
            db
                .select({
                    id: schema.challenges.id,
                    title: schema.challenges.title,
                    status: schema.challenges.status,
                    field: schema.challenges.field,
                    workMode: schema.challenges.workMode,
                    location: schema.challenges.location,
                    estimatedHours: schema.challenges.estimatedHours,
                    ipOwnership: schema.challenges.ipOwnership,
                    applyDeadline: schema.challenges.applyDeadline,
                    submitDeadline: schema.challenges.submitDeadline,
                    companyName: schema.companies.name,
                })
                .from(schema.challenges)
                .innerJoin(schema.companies, eq(schema.challenges.companyId, schema.companies.id))
                .where(eq(schema.challenges.id, detail.challengeId))
                .limit(1),
            db
                .select({
                    id: schema.applicationStatusHistory.id,
                    fromStatus: schema.applicationStatusHistory.fromStatus,
                    toStatus: schema.applicationStatusHistory.toStatus,
                    reason: schema.applicationStatusHistory.reason,
                    createdAt: schema.applicationStatusHistory.createdAt,
                    actorName: schema.users.name,
                })
                .from(schema.applicationStatusHistory)
                .leftJoin(schema.users, eq(schema.applicationStatusHistory.actorId, schema.users.id))
                .where(eq(schema.applicationStatusHistory.applicationId, id))
                .orderBy(asc(schema.applicationStatusHistory.createdAt)),
            db
                .select({
                    id: schema.consents.id,
                    type: schema.consents.type,
                    granted: schema.consents.granted,
                    termsVersion: schema.consents.termsVersion,
                    grantedAt: schema.consents.grantedAt,
                })
                .from(schema.consents)
                .where(eq(schema.consents.applicationId, id))
                .orderBy(asc(schema.consents.grantedAt)),
            db
                .select({
                    fitScore: schema.matchScores.fitScore,
                    potentialScore: schema.matchScores.potentialScore,
                    explanation: schema.matchScores.explanation,
                    algorithmVersion: schema.matchScores.algorithmVersion,
                    modelVersion: schema.matchScores.modelVersion,
                    computedAt: schema.matchScores.computedAt,
                })
                .from(schema.matchScores)
                .where(and(eq(schema.matchScores.applicationId, id), eq(schema.matchScores.kind, "SNAPSHOT")))
                .limit(1),
            db
                .select({ publishedAt: schema.results.publishedAt })
                .from(schema.results)
                .where(eq(schema.results.applicationId, id))
                .limit(1),
            listSubmissionVersions(actor, id).catch(() => []),
            isAiMatchEnabled(),
        ]);

    const ch = challengeRows[0];
    if (!ch) notFound();

    const snap = snapshotRows[0];

    const data: ApplicationDetailData = {
        id: detail.id,
        challengeId: detail.challengeId,
        status: detail.status,
        motivation: detail.motivation,
        cvId: detail.cvId,
        cvCopyName: detail.cvCopyName,
        retainConsent: detail.retainConsent,
        appliedAt: detail.appliedAt.toISOString(),
        shortlistedAt: detail.shortlistedAt ? detail.shortlistedAt.toISOString() : null,
        submittedAt: detail.submittedAt ? detail.submittedAt.toISOString() : null,
        decidedAt: detail.decidedAt ? detail.decidedAt.toISOString() : null,
        statusReason: detail.statusReason,
        profileSnapshot: detail.profileSnapshot,
        hasPublishedResult: Boolean(resultRows[0]?.publishedAt),
        challenge: {
            id: ch.id,
            title: ch.title,
            status: ch.status as ChallengeStatus,
            field: ch.field,
            workMode: ch.workMode as WorkMode,
            location: ch.location,
            estimatedHours: ch.estimatedHours,
            ipOwnership: ch.ipOwnership as IpOwnership,
            applyDeadline: ch.applyDeadline ? ch.applyDeadline.toISOString() : null,
            submitDeadline: ch.submitDeadline ? ch.submitDeadline.toISOString() : null,
            companyName: ch.companyName,
        },
        statusHistory: historyRows.map((h) => ({
            id: h.id,
            fromStatus: h.fromStatus,
            toStatus: h.toStatus,
            reason: h.reason,
            actorName: h.actorName,
            createdAt: h.createdAt.toISOString(),
        })),
        consents: consentRows.map((c) => ({
            id: c.id,
            type: c.type,
            granted: c.granted,
            termsVersion: c.termsVersion,
            grantedAt: c.grantedAt.toISOString(),
        })),
        aiSnapshot: snap
            ? {
                  fitScore: snap.fitScore,
                  potentialScore: snap.potentialScore,
                  explanation: snap.explanation,
                  algorithmVersion: snap.algorithmVersion,
                  modelVersion: snap.modelVersion,
                  computedAt: snap.computedAt.toISOString(),
              }
            : null,
        submissions: submissions.map((s) => ({
            version: s.version,
            submittedAt: s.submittedAt.toISOString(),
            isFinal: s.isFinal,
            repoUrl: s.repoUrl,
            demoUrl: s.demoUrl,
            videoUrl: s.videoUrl,
            notes: s.notes,
            files: s.files,
        })),
        aiEnabled,
        serverNowIso: new Date().toISOString(),
    };

    return <ApplicationDetailView data={data} />;
}
