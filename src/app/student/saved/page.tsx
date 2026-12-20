import { requirePageActor } from "@/lib/session";
import { listBookmarks } from "@/modules/report/queries";
import type { ChallengeStatus, WorkMode } from "@/modules/common/enums";
import {
    SavedChallengesView,
    type SavedChallengeItem,
} from "@/components/student-flow/saved-challenges-view";

interface PageProps {
    searchParams: Promise<{ cursor?: string }>;
}

interface RawBookmark {
    challengeId: string;
    title: string;
    summary: string;
    status: ChallengeStatus;
    field: string;
    workMode: WorkMode;
    location: string;
    estimatedHours: number;
    applyDeadline: Date | null;
    companyId: string;
    companyName: string;
    bookmarkedAt: Date;
}

export default async function StudentSavedPage({ searchParams }: PageProps) {
    const [actor, sp] = await Promise.all([requirePageActor("STUDENT"), searchParams]);
    const page = await listBookmarks(actor, { cursor: sp.cursor, limit: 20 });
    const rawItems = page.items as unknown as RawBookmark[];

    const items: SavedChallengeItem[] = rawItems.map((b) => ({
        challengeId: b.challengeId,
        title: b.title,
        summary: b.summary,
        status: b.status,
        field: b.field,
        workMode: b.workMode,
        location: b.location,
        estimatedHours: b.estimatedHours,
        applyDeadline: b.applyDeadline ? b.applyDeadline.toISOString() : null,
        companyId: b.companyId,
        companyName: b.companyName,
        bookmarkedAt: b.bookmarkedAt.toISOString(),
    }));

    return <SavedChallengesView initialItems={items} nextCursor={page.nextCursor} />;
}
