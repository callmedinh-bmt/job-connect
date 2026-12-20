import { requirePageActor } from "@/lib/session";
import { getMyCompanyProfile } from "@/modules/company/service";
import { listInterviewsForCompany } from "@/modules/interview/service";
import { companyDashboard } from "@/modules/report/dashboards";
import { toIso } from "@/lib/datetime";
import {
    CompanyDashboardView,
    type CompanyDashboardData,
} from "@/components/company/dashboard/company-dashboard-view";

export default async function CompanyDashboardPage() {
    const actor = await requirePageActor("COMPANY");
    const [dashboard, profile, upcomingInterviews] = await Promise.all([
        companyDashboard(actor),
        getMyCompanyProfile(actor),
        listInterviewsForCompany(actor, { upcomingOnly: true }),
    ]);

    const serialized: CompanyDashboardData = {
        company: {
            id: profile.company.id,
            name: profile.company.name,
            slug: profile.company.slug,
            status: profile.company.status,
        },
        kpis: dashboard.kpis,
        funnel: dashboard.funnel,
        dailyApplications: dashboard.dailyApplications,
        pendingGrading: dashboard.pendingGrading,
        resultDeadlines: dashboard.resultDeadlines.map((d) => ({
            ...d,
            resultsDueAt: d.resultsDueAt ? toIso(d.resultsDueAt) : null,
        })),
        challengeComparison: dashboard.challengeComparison,
        actionItems: dashboard.actionItems.map((item) => ({
            ...item,
            dueAt: item.dueAt ? toIso(item.dueAt) : null,
        })),
        upcomingInterviews: upcomingInterviews.map((iv) => ({
            id: iv.id,
            applicationId: iv.applicationId,
            challengeId: iv.challengeId,
            challengeTitle: iv.challengeTitle,
            studentId: iv.studentId,
            studentName: iv.studentName,
            studentCode: iv.studentCode,
            scheduledAt: toIso(iv.scheduledAt),
            durationMinutes: iv.durationMinutes,
            location: iv.location,
            status: iv.status,
            studentNote: iv.studentNote,
        })),
    };

    return <CompanyDashboardView data={serialized} />;
}
