import type { Metadata } from "next";
import { and, eq, inArray } from "drizzle-orm";
import { loadCompanyChallengeBase } from "@/components/grading/server-data";
import { CompanyInterviewsView } from "@/components/interviews/company-interviews-view";
import type { CompanyInterviewItem, InterviewEligibleCandidate } from "@/components/interviews/types";
import { db, schema } from "@/lib/db";
import { requirePageActor } from "@/lib/session";
import { listInterviewsForCompany } from "@/modules/interview/service";

interface PageProps {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ applicationId?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { id } = await params;
    const actor = await requirePageActor("COMPANY");
    try {
        const { challenge } = await loadCompanyChallengeBase(actor, id);
        return { title: `Lịch phỏng vấn — ${challenge.title} | Doanh nghiệp` };
    } catch {
        return { title: "Lịch phỏng vấn | Doanh nghiệp" };
    }
}

export default async function CompanyChallengeInterviewsPage({ params, searchParams }: PageProps) {
    const [actor, { id }, sp] = await Promise.all([requirePageActor("COMPANY"), params, searchParams]);
    const { challenge, companyId, memberRole } = await loadCompanyChallengeBase(actor, id);
    const canWrite = memberRole === "OWNER" || memberRole === "RECRUITER";

    const [rawInterviews, candidateApps, resultRows] = await Promise.all([
        listInterviewsForCompany(actor, { companyId, challengeId: id, upcomingOnly: false }),
        db
            .select({
                applicationId: schema.applications.id,
                studentName: schema.users.name,
                studentCode: schema.studentProfiles.studentCode,
            })
            .from(schema.applications)
            .innerJoin(schema.studentProfiles, eq(schema.applications.studentId, schema.studentProfiles.id))
            .innerJoin(schema.users, eq(schema.studentProfiles.userId, schema.users.id))
            .where(
                and(
                    eq(schema.applications.challengeId, id),
                    inArray(schema.applications.status, ["GRADED", "INTERVIEW"]),
                ),
            ),
        db
            .select({
                applicationId: schema.results.applicationId,
                total: schema.results.total,
            })
            .from(schema.results)
            .where(eq(schema.results.challengeId, id)),
    ]);

    const busyAppIds = new Set(
        rawInterviews.filter((iv) => iv.status !== "CANCELLED").map((iv) => iv.applicationId),
    );
    const scoreByApp = new Map(resultRows.map((r) => [r.applicationId, Number(r.total)]));

    const eligibleCandidates: InterviewEligibleCandidate[] = candidateApps
        .filter((c) => !busyAppIds.has(c.applicationId))
        .map((c) => ({
            applicationId: c.applicationId,
            studentName: c.studentName,
            studentCode: c.studentCode,
            totalScore: scoreByApp.get(c.applicationId) ?? null,
        }))
        .sort((a, b) => (b.totalScore ?? -1) - (a.totalScore ?? -1));

    const initialItems: CompanyInterviewItem[] = rawInterviews.map((iv) => ({
        id: iv.id,
        applicationId: iv.applicationId,
        challengeId: iv.challengeId,
        challengeTitle: iv.challengeTitle,
        studentId: iv.studentId,
        studentName: iv.studentName,
        studentCode: iv.studentCode,
        scheduledAt: iv.scheduledAt.toISOString(),
        durationMinutes: iv.durationMinutes,
        location: iv.location,
        status: iv.status,
        studentNote: iv.studentNote,
        createdAt: iv.createdAt.toISOString(),
    }));

    return (
        <CompanyInterviewsView
            challenge={challenge}
            initialItems={initialItems}
            eligibleCandidates={eligibleCandidates}
            initialApplicationId={sp.applicationId}
            canWrite={canWrite}
        />
    );
}
