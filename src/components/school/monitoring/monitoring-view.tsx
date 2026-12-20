"use client";

import Link from "next/link";
import { AlertTriangle, Clock, Eye } from "@untitledui/icons";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, type FilterField } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { CHALLENGE_STATUS_LABEL } from "@/modules/common/labels";
import { ReportsList, REPORT_FILTER_OPTIONS, type MonitoringReportRow } from "./reports-list";
import { SectionTabs } from "./section-tabs";
import { SimpleTable, type SimpleColumn } from "./simple-table";

export type { MonitoringReportRow };
export type MonitoringTab = "active" | "overdue" | "reports";

export interface MonitoringChallengeRow {
    id: string;
    title: string;
    status: string;
    companyName: string;
    applicationsCount: number | null;
    shortlistedCount: number | null;
    submittedCount: number | null;
    submitDeadline: string | null;
    resultsDueAt: string | null;
    /** Số giờ còn lại tới hạn công bố; âm là đã trễ; null khi chưa đặt hạn. */
    hoursToDue: number | null;
}

export interface MonitoringViewProps {
    view: MonitoringTab;
    challenges: MonitoringChallengeRow[];
    reports: MonitoringReportRow[];
    nextCursor: string | null;
    deadlineDays: number;
}

const ACTIVE_FILTERS: FilterField[] = [
    { type: "search", name: "q", label: "Tìm bài toán", placeholder: "Tên bài toán hoặc doanh nghiệp" },
    {
        type: "select",
        name: "status",
        label: "Trạng thái",
        options: (["OPEN", "SCREENING", "IN_PROGRESS", "GRADING"] as const).map((s) => ({ label: CHALLENGE_STATUS_LABEL[s].label, value: s })),
    },
];

const REPORT_FILTERS: FilterField[] = [{ type: "select", name: "status", label: "Trạng thái xử lý", options: REPORT_FILTER_OPTIONS }];

const durationText = (hours: number): string => {
    const abs = Math.abs(hours);
    return abs >= 24 ? `${formatNumber(Math.floor(abs / 24))} ngày` : `${formatNumber(abs)} giờ`;
};

/** Cảnh báo hạn công bố bằng biểu tượng và chữ: trễ hạn, sắp đến hạn (dưới 3 ngày) hoặc còn thời gian. */
function DueCell({ row }: { row: MonitoringChallengeRow }) {
    if (row.hoursToDue === null) return <span className="text-tertiary">Chưa đặt hạn</span>;
    return (
        <div className="flex flex-col items-start gap-1">
            {row.hoursToDue < 0 ? (
                <BadgeWithIcon color="error" size="sm" iconLeading={AlertTriangle}>
                    Trễ {durationText(row.hoursToDue)}
                </BadgeWithIcon>
            ) : row.hoursToDue < 72 ? (
                <BadgeWithIcon color="warning" size="sm" iconLeading={Clock}>
                    Còn {durationText(row.hoursToDue)}
                </BadgeWithIcon>
            ) : (
                <span className="text-sm text-secondary">Còn {durationText(row.hoursToDue)}</span>
            )}
            <span className="tabular text-xs text-tertiary">{formatDateTime(row.resultsDueAt)}</span>
        </div>
    );
}

const count = (n: number | null) => (n === null ? "—" : formatNumber(n));

const CHALLENGE_COLUMNS: SimpleColumn<MonitoringChallengeRow>[] = [
    {
        id: "title",
        label: "Bài toán",
        cell: (r) => (
            <div className="flex min-w-0 flex-col gap-0.5">
                <Link href={`/school/reviews/${r.id}`} className="font-semibold text-primary hover:text-brand-secondary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">{r.title}</Link>
                <span className="text-xs font-normal text-tertiary">{r.companyName}</span>
            </div>
        ),
    },
    { id: "status", label: "Trạng thái", cell: (r) => <StatusBadge kind="challenge" status={r.status} size="sm" /> },
    {
        id: "applications",
        label: "Đơn / vào vòng / đã nộp",
        cell: (r) => (
            <span className="tabular">
                {count(r.applicationsCount)} / {count(r.shortlistedCount)} / {count(r.submittedCount)}
            </span>
        ),
    },
    { id: "submit", label: "Hạn nộp bài", cell: (r) => <span className="tabular">{formatDateTime(r.submitDeadline)}</span> },
    { id: "due", label: "Hạn công bố", cell: (r) => <DueCell row={r} /> },
];

export function MonitoringView({ view, challenges, reports, nextCursor, deadlineDays }: MonitoringViewProps) {
    const shown = view === "reports" ? reports.length : challenges.length;

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Giám sát bài toán"
                description={`Theo dõi các bài toán đang chạy, bài toán trễ hạn công bố kết quả (hạn là ${deadlineDays} ngày sau hạn nộp) và báo cáo vi phạm.`}
            />

            <SectionTabs
                label="Chế độ giám sát"
                basePath="/school/monitoring"
                active={view}
                tabs={[
                    { id: "active", label: "Đang chạy" },
                    { id: "overdue", label: "Trễ hạn công bố" },
                    { id: "reports", label: "Báo cáo vi phạm" },
                ]}
            />

            {view !== "overdue" && <FilterBar fields={view === "active" ? ACTIVE_FILTERS : REPORT_FILTERS} saveKey={`school-monitoring-${view}`} />}

            {view === "reports" ? (
                reports.length === 0 ? (
                    <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
                        <EmptyState icon={Eye} title="Không có báo cáo vi phạm" description="Khi sinh viên hoặc doanh nghiệp báo cáo một bài toán, báo cáo sẽ hiện ở đây để bạn xử lý." />
                    </div>
                ) : (
                    <ReportsList items={reports} />
                )
            ) : (
                <SimpleTable
                    caption={view === "active" ? "Bài toán đang chạy" : "Bài toán trễ hạn công bố"}
                    columns={CHALLENGE_COLUMNS}
                    rows={challenges}
                    summary={`Hiển thị ${formatNumber(challenges.length)} bài toán`}
                    empty={
                        <EmptyState
                            icon={Eye}
                            title={view === "active" ? "Không có bài toán đang chạy" : "Không có bài toán trễ hạn"}
                            description={
                                view === "active"
                                    ? "Thử bỏ bớt bộ lọc, hoặc chờ doanh nghiệp mở bài toán mới."
                                    : "Mọi bài toán đều đã công bố kết quả đúng hạn."
                            }
                        />
                    }
                />
            )}

            {shown > 0 && <CursorPagination nextCursor={nextCursor} shown={shown} />}
        </div>
    );
}
