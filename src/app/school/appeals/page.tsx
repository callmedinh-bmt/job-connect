import { requirePageActor } from "@/lib/session";
import { APPEAL_STATUS } from "@/modules/common/enums";
import { listAppeals } from "@/modules/school/queries";
import { AppealsView, type AppealRow } from "@/components/school/appeals/appeals-view";

interface PageProps {
    searchParams: Promise<{ status?: string; cursor?: string }>;
}

export default async function SchoolAppealsPage({ searchParams }: PageProps) {
    const [actor, sp] = await Promise.all([requirePageActor("SCHOOL"), searchParams]);
    const status = APPEAL_STATUS.find((s) => s === sp.status);
    const page = await listAppeals(actor, { status, cursor: sp.cursor || undefined, limit: 20 });

    const items: AppealRow[] = page.items.map((raw) => {
        const r = raw as {
            id: string; challengeId: string; challengeTitle: string; companyName: string; studentName: string; studentCode: string | null;
            status: string; companyReply: string | null; createdAt: Date;
        };
        return {
            id: r.id,
            challengeId: r.challengeId,
            challengeTitle: r.challengeTitle,
            companyName: r.companyName,
            studentName: r.studentName,
            studentCode: r.studentCode,
            status: r.status,
            hasReply: Boolean(r.companyReply),
            createdAt: r.createdAt.toISOString(),
        };
    });

    return <AppealsView items={items} nextCursor={page.nextCursor} />;
}
