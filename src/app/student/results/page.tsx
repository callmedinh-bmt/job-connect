import { inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { listStudentApplications } from "@/modules/application/queries";
import type { AppealStatus, ApplicationStatus } from "@/modules/common/enums";
import {
    StudentResultsListView,
    type PublishedResultSummary,
} from "@/components/student-flow/results-list-view";

interface RawStudentApp {
    id: string;
    challengeId: string;
    status: ApplicationStatus;
    challenge: {
        id: string;
        title: string;
        company: { id: string; name: string };
    };
    result: { total: number | null; rank: number | null; publishedAt: Date } | null;
}

export default async function StudentResultsPage() {
    const actor = await requirePageActor("STUDENT");
    const rawApps = (await listStudentApplications(actor)) as unknown as RawStudentApp[];
    const publishedApps = rawApps.filter((a) => a.result !== null);

    const appIds = publishedApps.map((a) => a.id);
    const appeals =
        appIds.length > 0
            ? await db
                  .select({
                      applicationId: schema.appeals.applicationId,
                      status: schema.appeals.status,
                  })
                  .from(schema.appeals)
                  .where(inArray(schema.appeals.applicationId, appIds))
            : [];
    const appealByApp = new Map<string, AppealStatus>(appeals.map((a) => [a.applicationId, a.status]));

    const items: PublishedResultSummary[] = publishedApps.map((a) => ({
        applicationId: a.id,
        challengeId: a.challengeId,
        challengeTitle: a.challenge.title,
        companyName: a.challenge.company.name,
        applicationStatus: a.status,
        total: a.result!.total,
        rank: a.result!.rank,
        publishedAt: a.result!.publishedAt.toISOString(),
        appealStatus: appealByApp.get(a.id) ?? null,
    }));

    return <StudentResultsListView items={items} />;
}
