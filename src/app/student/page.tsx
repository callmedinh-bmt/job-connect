import { requirePageActor } from "@/lib/session";
import { isAiMatchEnabled } from "@/modules/matching/queries";
import { studentDashboard } from "@/modules/report/dashboards";
import { StudentDashboardView, type StudentDashboardData } from "@/components/student/dashboard-view";
import { toIso } from "@/lib/datetime";

export default async function StudentDashboardPage() {
    const actor = await requirePageActor("STUDENT");
    const [dashboard, aiEnabled] = await Promise.all([studentDashboard(actor), isAiMatchEnabled()]);

    const serialized: StudentDashboardData = {
        aiEnabled,
        profile: dashboard.profile,
        applications: dashboard.applications,
        publishedResults: dashboard.publishedResults,
        nearestDeadlines: dashboard.nearestDeadlines.map((d) => ({
            ...d,
            submitDeadline: d.submitDeadline ? toIso(d.submitDeadline) : null,
        })),
        recommendations: dashboard.recommendations.map((r) => ({
            ...r,
            applyDeadline: r.applyDeadline ? toIso(r.applyDeadline) : null,
        })),
        missingSkills: dashboard.missingSkills,
        scoresByCategory: dashboard.scoresByCategory,
        upcomingInterviews: dashboard.upcomingInterviews.map((iv) => ({
            ...iv,
            scheduledAt: toIso(iv.scheduledAt),
        })),
        recentActivity: dashboard.recentActivity.map((act) => ({
            ...act,
            createdAt: toIso(act.createdAt),
        })),
    };

    return <StudentDashboardView data={serialized} />;
}
