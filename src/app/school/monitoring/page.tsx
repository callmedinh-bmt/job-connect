import { requirePageActor } from "@/lib/session";
import { REPORT_STATUS } from "@/modules/common/enums";
import { getSetting } from "@/modules/common/settings";
import { listActiveChallenges, listOverdueResults, listViolationReports } from "@/modules/school/queries";
import {
    MonitoringView,
    type MonitoringChallengeRow,
    type MonitoringReportRow,
    type MonitoringTab,
} from "@/components/school/monitoring/monitoring-view";

const ACTIVE_STATUSES = ["OPEN", "SCREENING", "IN_PROGRESS", "GRADING"] as const;
const HOUR_MS = 3_600_000;
type ReportStatus = (typeof REPORT_STATUS)[number];

interface PageProps {
    searchParams: Promise<{ view?: string; q?: string; status?: string; cursor?: string }>;
}

/** Số giờ từ bây giờ tới mốc `due`; âm là đã qua. */
const hoursUntil = (due: Date): number => Math.floor((due.getTime() - Date.now()) / HOUR_MS);

const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

export default async function SchoolMonitoringPage({ searchParams }: PageProps) {
    const [actor, sp] = await Promise.all([requirePageActor("SCHOOL"), searchParams]);
    const view: MonitoringTab = sp.view === "overdue" || sp.view === "reports" ? sp.view : "active";
    const cursor = sp.cursor || undefined;
    const q = sp.q?.trim() || undefined;
    const deadlineDays = await getSetting("results.deadlineDays");

    let challenges: MonitoringChallengeRow[] = [];
    let reports: MonitoringReportRow[] = [];
    let nextCursor: string | null = null;

    if (view === "active") {
        const status = ACTIVE_STATUSES.find((s) => s === sp.status);
        const page = await listActiveChallenges(actor, { q, status, cursor, limit: 20 });
        nextCursor = page.nextCursor;
        challenges = page.items.map((raw) => {
            const r = raw as {
                id: string; title: string; status: string; companyName: string;
                applicationsCount: number; shortlistedCount: number; submittedCount: number;
                submitDeadline: Date | null; resultsDueAt: Date | null;
            };
            return {
                id: r.id,
                title: r.title,
                status: r.status,
                companyName: r.companyName,
                applicationsCount: r.applicationsCount,
                shortlistedCount: r.shortlistedCount,
                submittedCount: r.submittedCount,
                submitDeadline: iso(r.submitDeadline),
                resultsDueAt: iso(r.resultsDueAt),
                hoursToDue: r.resultsDueAt ? hoursUntil(r.resultsDueAt) : null,
            };
        });
    } else if (view === "overdue") {
        const page = await listOverdueResults(actor, { cursor, limit: 20 });
        nextCursor = page.nextCursor;
        challenges = page.items.map((raw) => {
            const r = raw as {
                id: string; title: string; status: string; companyName: string;
                submitDeadline: Date | null; resultsDueAt: Date | null; overdueHours: number;
            };
            return {
                id: r.id,
                title: r.title,
                status: r.status,
                companyName: r.companyName,
                applicationsCount: null,
                shortlistedCount: null,
                submittedCount: null,
                submitDeadline: iso(r.submitDeadline),
                resultsDueAt: iso(r.resultsDueAt),
                hoursToDue: -Math.max(1, r.overdueHours),
            };
        });
    } else {
        const status = REPORT_STATUS.find((s): s is ReportStatus => s === sp.status);
        const page = await listViolationReports(actor, { status, cursor, limit: 20 });
        nextCursor = page.nextCursor;
        reports = page.items.map((raw) => {
            const r = raw as {
                id: string; challengeId: string; challengeTitle: string; companyName: string; reporterName: string;
                reporterRole: "STUDENT" | "COMPANY" | "SCHOOL"; reason: string; status: ReportStatus;
                resolution: string | null; createdAt: Date;
            };
            return {
                id: r.id,
                challengeId: r.challengeId,
                challengeTitle: r.challengeTitle,
                companyName: r.companyName,
                reporterName: r.reporterName,
                reporterRole: r.reporterRole,
                reason: r.reason,
                status: r.status,
                resolution: r.resolution,
                createdAt: r.createdAt.toISOString(),
            };
        });
    }

    return <MonitoringView view={view} challenges={challenges} reports={reports} nextCursor={nextCursor} deadlineDays={deadlineDays} />;
}
