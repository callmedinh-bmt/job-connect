import { requirePageActor } from "@/lib/session";
import { isAiMatchEnabled } from "@/modules/matching/queries";
import { studentDashboard } from "@/modules/report/dashboards";
import { StudentDashboardView, type StudentDashboardData } from "@/components/student/dashboard-view";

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
            submitDeadline: d.submitDeadline ? d.submitDeadline.toISOString() : null,
        })),
        recommendations: dashboard.recommendations.map((r) => ({
            ...r,
            applyDeadline: r.applyDeadline ? r.applyDeadline.toISOString() : null,
        })),
        missingSkills: dashboard.missingSkills,
        scoresByCategory: dashboard.scoresByCategory,
        upcomingInterviews: dashboard.upcomingInterviews.map((iv) => ({
            ...iv,
            scheduledAt: iv.scheduledAt.toISOString(),
        })),
        recentActivity: dashboard.recentActivity.map((act) => ({
            ...act,
            createdAt: act.createdAt.toISOString(),
        })),
    };

    return <StudentDashboardView data={serialized} />;
}
