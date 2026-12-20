import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { listStudentApplications } from "@/modules/application/queries";
import { isAiMatchEnabled } from "@/modules/matching/queries";
import type { ApplicationStatus, ChallengeStatus } from "@/modules/common/enums";
import {
    StudentApplicationsView,
    type StudentApplicationItem,
} from "@/components/student-flow/applications-view";

interface PageProps {
    searchParams: Promise<{ view?: string; status?: string; q?: string }>;
}

interface RawStudentApp {
    id: string;
    challengeId: string;
    status: ApplicationStatus;
    appliedAt: Date;
    shortlistedAt: Date | null;
    submittedAt: Date | null;
    decidedAt: Date | null;
    statusReason: string | null;
    challenge: {
        id: string;
        title: string;
        status: ChallengeStatus;
        applyDeadline: Date | null;
        submitDeadline: Date | null;
        company: { id: string; name: string; logoUrl: string | null };
    };
    result: { total: number | null; rank: number | null; publishedAt: Date } | null;
}

export default async function StudentApplicationsPage({ searchParams }: PageProps) {
    const [actor, sp] = await Promise.all([requirePageActor("STUDENT"), searchParams]);
    const [rawApps, aiEnabled] = await Promise.all([listStudentApplications(actor), isAiMatchEnabled()]);
    const apps = rawApps as unknown as RawStudentApp[];

    const appIds = apps.map((a) => a.id);
    const snapshotRows =
        aiEnabled && appIds.length > 0
            ? await db
                  .select({
                      applicationId: schema.matchScores.applicationId,
                      fitScore: schema.matchScores.fitScore,
                  })
                  .from(schema.matchScores)
                  .where(
                      and(
                          inArray(schema.matchScores.applicationId, appIds),
                          eq(schema.matchScores.kind, "SNAPSHOT"),
                      ),
                  )
            : [];

    const fitByApp = new Map<string, number>();
    for (const row of snapshotRows) {
        if (row.applicationId) fitByApp.set(row.applicationId, row.fitScore);
    }

    const items: StudentApplicationItem[] = apps.map((a) => ({
        id: a.id,
        challengeId: a.challengeId,
        status: a.status,
        appliedAt: a.appliedAt.toISOString(),
        shortlistedAt: a.shortlistedAt ? a.shortlistedAt.toISOString() : null,
        submittedAt: a.submittedAt ? a.submittedAt.toISOString() : null,
        decidedAt: a.decidedAt ? a.decidedAt.toISOString() : null,
        statusReason: a.statusReason,
        fitScore: fitByApp.get(a.id) ?? null,
        challenge: {
            id: a.challenge.id,
            title: a.challenge.title,
            status: a.challenge.status,
            applyDeadline: a.challenge.applyDeadline ? a.challenge.applyDeadline.toISOString() : null,
            submitDeadline: a.challenge.submitDeadline ? a.challenge.submitDeadline.toISOString() : null,
            company: a.challenge.company,
        },
        result: a.result
            ? {
                  total: a.result.total,
                  rank: a.result.rank,
                  publishedAt: a.result.publishedAt.toISOString(),
              }
            : null,
    }));

    return (
        <StudentApplicationsView
            items={items}
            serverNowIso={new Date().toISOString()}
            aiEnabled={aiEnabled}
            initialView={sp.view === "kanban" ? "kanban" : "table"}
            initialStatus={sp.status ?? ""}
            initialQuery={sp.q ?? ""}
        />
    );
}
