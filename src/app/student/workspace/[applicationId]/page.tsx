import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { getApplicationDetail } from "@/modules/application/queries";
import { AppError } from "@/modules/common/errors";
import { listSubmissionVersions } from "@/modules/submission/service";
import type { ApplicationStatus, ChallengeStatus } from "@/modules/common/enums";
import { sanitizeChallengeHtml } from "@/components/challenge/sanitize";
import { WorkspaceView, type WorkspaceData } from "@/components/student-flow/workspace-view";

interface PageProps {
    params: Promise<{ applicationId: string }>;
}

interface RawAppDetail {
    id: string;
    challengeId: string;
    status: ApplicationStatus;
}

export default async function StudentWorkspacePage({ params }: PageProps) {
    const [actor, { applicationId }] = await Promise.all([requirePageActor("STUDENT"), params]);

    let detail: RawAppDetail;
    try {
        detail = (await getApplicationDetail(actor, applicationId)) as unknown as RawAppDetail;
    } catch (err) {
        if (err instanceof AppError && (err.code === "NOT_FOUND" || err.code === "FORBIDDEN")) {
            notFound();
        }
        throw err;
    }

    const [challengeRows, attachmentRows, versions] = await Promise.all([
        db
            .select({
                id: schema.challenges.id,
                title: schema.challenges.title,
                status: schema.challenges.status,
                context: schema.challenges.context,
                problem: schema.challenges.problem,
                requirements: schema.challenges.requirements,
                deliverables: schema.challenges.deliverables,
                submitDeadline: schema.challenges.submitDeadline,
                companyName: schema.companies.name,
            })
            .from(schema.challenges)
            .innerJoin(schema.companies, eq(schema.challenges.companyId, schema.companies.id))
            .where(eq(schema.challenges.id, detail.challengeId))
            .limit(1),
        db
            .select({
                id: schema.challengeAttachments.id,
                fileName: schema.challengeAttachments.fileName,
                mime: schema.challengeAttachments.mime,
                size: schema.challengeAttachments.size,
                createdAt: schema.challengeAttachments.createdAt,
            })
            .from(schema.challengeAttachments)
            .where(eq(schema.challengeAttachments.challengeId, detail.challengeId)),
        listSubmissionVersions(actor, applicationId).catch(() => []),
    ]);

    const ch = challengeRows[0];
    if (!ch) notFound();

    const data: WorkspaceData = {
        applicationId: detail.id,
        applicationStatus: detail.status,
        challengeId: ch.id,
        challengeTitle: ch.title,
        challengeStatus: ch.status as ChallengeStatus,
        companyName: ch.companyName,
        submitDeadline: ch.submitDeadline ? ch.submitDeadline.toISOString() : null,
        serverNowIso: new Date().toISOString(),
        contextHtml: sanitizeChallengeHtml(ch.context),
        problemHtml: sanitizeChallengeHtml(ch.problem),
        requirementsHtml: sanitizeChallengeHtml(ch.requirements),
        deliverablesHtml: sanitizeChallengeHtml(ch.deliverables),
        attachments: attachmentRows.map((att) => ({
            id: att.id,
            fileName: att.fileName,
            mime: att.mime,
            size: att.size,
            createdAt: att.createdAt.toISOString(),
        })),
        initialVersions: versions.map((v) => ({
            version: v.version,
            submittedAt: v.submittedAt.toISOString(),
            isFinal: v.isFinal,
            repoUrl: v.repoUrl,
            demoUrl: v.demoUrl,
            videoUrl: v.videoUrl,
            notes: v.notes,
            files: v.files,
        })),
    };

    return <WorkspaceView data={data} />;
}
