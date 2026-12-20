import { requirePageActor } from "@/lib/session";
import { schoolDashboard } from "@/modules/report/dashboards";
import { queryAuditLogs } from "@/modules/school/queries";
import { SchoolDashboardView, type SchoolDashboardData } from "@/components/school/dashboard/school-dashboard-view";
import { toIso } from "@/lib/datetime";

const AUDIT_ACTION_LABEL: Record<string, string> = {
    "challenge.submit": "Doanh nghiệp gửi duyệt bài toán",
    "challenge.review.approve": "Đã duyệt bài toán",
    "challenge.review.request_changes": "Yêu cầu chỉnh sửa bài toán",
    "challenge.review.reject": "Từ chối bài toán",
    "challenge.approve": "Đã duyệt bài toán",
    "challenge.reject": "Từ chối bài toán",
    "challenge.request_changes": "Yêu cầu chỉnh sửa bài toán",
    "company.verify": "Xác minh doanh nghiệp",
    "company.reject": "Từ chối xác minh doanh nghiệp",
    "company.suspend": "Tạm khóa doanh nghiệp",
    "student.verify": "Xác minh hồ sơ sinh viên",
    "student.import": "Nhập danh sách sinh viên từ Excel",
    "user.lock": "Khóa tài khoản người dùng",
    "user.unlock": "Mở khóa tài khoản người dùng",
    "appeal.resolve": "Giải quyết yêu cầu phúc tra",
    "report.resolve": "Xử lý báo cáo vi phạm",
};

function formatAuditTitle(action: string, entityType: string): string {
    return AUDIT_ACTION_LABEL[action] ?? `${action} (${entityType})`;
}

export default async function SchoolDashboardPage() {
    const actor = await requirePageActor("SCHOOL");
    const [raw, auditPage] = await Promise.all([
        schoolDashboard(actor),
        queryAuditLogs(actor, { limit: 10 }),
    ]);

    const recentActivity = auditPage.items.map((item) => {
        const row = item as {
            id: string;
            action: string;
            entityType: string;
            actorName: string | null;
            after: Record<string, unknown> | null;
            createdAt: Date;
        };
        const note =
            typeof row.after?.reason === "string"
                ? row.after.reason
                : typeof row.after?.note === "string"
                  ? row.after.note
                  : null;
        return {
            id: row.id,
            title: formatAuditTitle(row.action, row.entityType),
            actor: row.actorName,
            at: toIso(row.createdAt),
            reason: note,
        };
    });

    const data: SchoolDashboardData = {
        kpis: raw.kpis,
        approvalQueue: {
            challenges: raw.approvalQueue.challenges.map((c) => ({
                ...c,
                createdAt: toIso(c.createdAt),
            })),
            companies: raw.approvalQueue.companies.map((c) => ({
                ...c,
                createdAt: toIso(c.createdAt),
            })),
            appeals: raw.approvalQueue.appeals.map((a) => ({
                ...a,
                createdAt: toIso(a.createdAt),
            })),
            reports: raw.approvalQueue.reports.map((r) => ({
                ...r,
                createdAt: toIso(r.createdAt),
            })),
        },
        studentsByFaculty: raw.studentsByFaculty,
        overdueResults: raw.overdueResults.map((r) => ({
            ...r,
            resultsDueAt: r.resultsDueAt ? toIso(r.resultsDueAt) : null,
        })),
        monthlyTrends: raw.monthlyTrends,
        topDemandedSkills: raw.topDemandedSkills,
        recentActivity,
    };

    return <SchoolDashboardView data={data} />;
}
