"use client";

import { useState } from "react";
import Link from "next/link";
import {
    AlertCircle,
    AlertTriangle,
    ArrowRight,
    Building07,
    CheckCircle,
    CheckVerified02,
    Clock,
    FileCheck02,
    Flag02,
    GraduationHat01,
    RefreshCcw01,
    TrendUp01,
} from "@untitledui/icons";
import { Badge, BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { BarChartCard, LineChartCard } from "@/components/shared/charts";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { Timeline, type TimelineItem } from "@/components/shared/timeline";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { cx } from "@/utils/cx";

export interface SchoolDashboardData {
    kpis: {
        pendingReviews: {
            challenges: number;
            companies: number;
            appeals: number;
            reports: number;
            total: number;
        };
        participatingStudents: {
            total: number;
            current30d: number;
            previous30d: number;
        };
        selectionRate: {
            rate: number;
            selected: number;
            totalDecided: number;
            current30d: { rate: number; selected: number; totalDecided: number };
            previous30d: { rate: number; selected: number; totalDecided: number };
        };
        overdueCompaniesCount: number;
    };
    approvalQueue: {
        challenges: { id: string; title: string; companyName: string; createdAt: string; waitHours: number }[];
        companies: { id: string; name: string; createdAt: string; waitHours: number }[];
        appeals: { id: string; challengeId: string; challengeTitle: string; status: string; createdAt: string; waitHours: number }[];
        reports: { id: string; challengeId: string; challengeTitle: string; createdAt: string; waitHours: number }[];
    };
    studentsByFaculty: {
        facultyId: string;
        facultyName: string;
        totalStudents: number;
        participatingStudents: number;
        selectedStudents: number;
    }[];
    overdueResults: {
        challengeId: string;
        title: string;
        companyId: string;
        companyName: string;
        resultsDueAt: string | null;
        overdueDays: number;
    }[];
    monthlyTrends: {
        month: string;
        challengesCount: number;
        applicationsCount: number;
        selectedCount: number;
    }[];
    topDemandedSkills: {
        skillId: string;
        name: string;
        category: string;
        challengeCount: number;
    }[];
    recentActivity: TimelineItem[];
}

type QueueTab = "challenges" | "companies" | "appeals" | "reports";

function computeDeltaPercent(current: number, previous: number): number {
    if (previous === 0) return current > 0 ? 100 : 0;
    return ((current - previous) / previous) * 100;
}

function formatWaitDuration(waitHours: number): string {
    if (waitHours < 1) return "Dưới 1 giờ";
    if (waitHours < 24) return `${formatNumber(Math.round(waitHours))} giờ`;
    const days = Math.floor(waitHours / 24);
    const remHours = Math.round(waitHours % 24);
    return remHours > 0 ? `${formatNumber(days)} ngày ${remHours} giờ` : `${formatNumber(days)} ngày`;
}

function WaitTimeBadge({ waitHours }: { waitHours: number }) {
    if (waitHours >= 48) {
        return (
            <BadgeWithIcon color="error" size="sm" iconLeading={AlertTriangle}>
                <span className="tabular">Chờ lâu · {formatWaitDuration(waitHours)}</span>
            </BadgeWithIcon>
        );
    }
    if (waitHours >= 24) {
        return (
            <BadgeWithIcon color="warning" size="sm" iconLeading={Clock}>
                <span className="tabular">Cần ưu tiên · {formatWaitDuration(waitHours)}</span>
            </BadgeWithIcon>
        );
    }
    return (
        <BadgeWithIcon color="gray" size="sm" iconLeading={Clock}>
            <span className="tabular">{formatWaitDuration(waitHours)}</span>
        </BadgeWithIcon>
    );
}

function formatMonthLabel(ym: string): string {
    const parts = ym.split("-");
    if (parts.length !== 2) return ym;
    return `Th${Number(parts[1])}/${parts[0]}`;
}

export function SchoolDashboardView({ data }: { data: SchoolDashboardData }) {
    const [activeQueueTab, setActiveQueueTab] = useState<QueueTab>(() => {
        if (data.approvalQueue.challenges.length > 0) return "challenges";
        if (data.approvalQueue.companies.length > 0) return "companies";
        if (data.approvalQueue.appeals.length > 0) return "appeals";
        if (data.approvalQueue.reports.length > 0) return "reports";
        return "challenges";
    });

    const studentsDelta = computeDeltaPercent(
        data.kpis.participatingStudents.current30d,
        data.kpis.participatingStudents.previous30d,
    );

    const selectionRateDelta =
        data.kpis.selectionRate.previous30d.totalDecided === 0 && data.kpis.selectionRate.current30d.totalDecided === 0
            ? 0
            : data.kpis.selectionRate.current30d.rate - data.kpis.selectionRate.previous30d.rate;

    const facultyChartData = data.studentsByFaculty.map((f) => ({
        facultyName: f.facultyName,
        participatingStudents: f.participatingStudents,
        selectedStudents: f.selectedStudents,
    }));

    const trendChartData = data.monthlyTrends.map((m) => ({
        month: formatMonthLabel(m.month),
        challengesCount: m.challengesCount,
        applicationsCount: m.applicationsCount,
        selectedCount: m.selectedCount,
    }));

    const queueTabs: { key: QueueTab; label: string; count: number; href: string }[] = [
        { key: "challenges", label: "Bài toán", count: data.kpis.pendingReviews.challenges, href: "/school/reviews" },
        { key: "companies", label: "Doanh nghiệp", count: data.kpis.pendingReviews.companies, href: "/school/companies?status=PENDING" },
        { key: "appeals", label: "Phúc tra", count: data.kpis.pendingReviews.appeals, href: "/school/appeals" },
        { key: "reports", label: "Báo cáo vi phạm", count: data.kpis.pendingReviews.reports, href: "/school/monitoring" },
    ];

    const activeTabMeta = queueTabs.find((t) => t.key === activeQueueTab) ?? queueTabs[0]!;

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Tổng quan nhà trường"
                description="Theo dõi hàng chờ phê duyệt, mức độ tham gia của sinh viên, doanh nghiệp trễ hạn và xu hướng tuyển chọn."
                actions={
                    <>
                        <Button href="/school/companies?status=PENDING" color="secondary" size="md" iconLeading={Building07}>
                            Xác minh doanh nghiệp
                        </Button>
                        <Button href="/school/reviews" color="primary" size="md" iconTrailing={ArrowRight}>
                            Duyệt bài toán
                        </Button>
                    </>
                }
            />

            {/* Hàng 1: 4 chỉ số vận hành chính */}
            <section aria-label="Chỉ số tổng quan" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                    label="Hàng chờ cần xử lý"
                    value={data.kpis.pendingReviews.total}
                    icon={CheckVerified02}
                    hint={
                        <span>
                            {formatNumber(data.kpis.pendingReviews.challenges)} bài toán · {formatNumber(data.kpis.pendingReviews.companies)} DN ·{" "}
                            {formatNumber(data.kpis.pendingReviews.appeals + data.kpis.pendingReviews.reports)} xử lý khác
                        </span>
                    }
                />
                <StatCard
                    label="Sinh viên tham gia"
                    value={data.kpis.participatingStudents.total}
                    delta={studentsDelta}
                    deltaLabel="30 ngày qua"
                    icon={GraduationHat01}
                    hint={<span>{formatNumber(data.kpis.participatingStudents.current30d)} SV mới trong 30 ngày</span>}
                />
                <StatCard
                    label="Tỷ lệ được tuyển"
                    value={`${formatNumber(data.kpis.selectionRate.rate, 1)}%`}
                    delta={selectionRateDelta}
                    deltaLabel="điểm % so kỳ trước"
                    icon={TrendUp01}
                    hint={
                        <span>
                            {formatNumber(data.kpis.selectionRate.selected)} / {formatNumber(data.kpis.selectionRate.totalDecided)} đơn đã có kết quả
                        </span>
                    }
                />
                <StatCard
                    label="Doanh nghiệp trễ kết quả"
                    value={data.kpis.overdueCompaniesCount}
                    icon={AlertTriangle}
                    hint={
                        data.overdueResults.length > 0 ? (
                            <span className="font-medium text-error-primary">
                                {formatNumber(data.overdueResults.length)} bài toán quá hạn công bố
                            </span>
                        ) : (
                            <span>Không có bài toán quá hạn</span>
                        )
                    }
                />
            </section>

            {/* Hàng 2: Hàng chờ duyệt (trái) + Doanh nghiệp trễ kết quả (phải) */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <section
                    aria-labelledby="approval-queue-heading"
                    className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary xl:col-span-7"
                >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex flex-col gap-0.5">
                            <h2 id="approval-queue-heading" className="text-md font-semibold text-primary">
                                Hàng chờ duyệt & xử lý
                            </h2>
                            <p className="text-sm text-tertiary">
                                Sắp xếp theo thời gian chờ lâu nhất lên đầu. Mục chờ trên 48 giờ được đánh dấu cảnh báo.
                            </p>
                        </div>
                        <Button href={activeTabMeta.href} color="link-color" size="sm" iconTrailing={ArrowRight}>
                            Xem tất cả
                        </Button>
                    </div>

                    <div role="tablist" aria-label="Phân loại hàng chờ" className="flex flex-wrap gap-2 border-b border-secondary pb-3">
                        {queueTabs.map((tab) => {
                            const selected = tab.key === activeQueueTab;
                            return (
                                <button
                                    key={tab.key}
                                    type="button"
                                    role="tab"
                                    aria-selected={selected}
                                    onClick={() => setActiveQueueTab(tab.key)}
                                    className={cx(
                                        "inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                                        selected
                                            ? "bg-brand-primary_alt text-brand-secondary ring-1 ring-brand"
                                            : "bg-secondary text-secondary hover:bg-secondary_hover",
                                    )}
                                >
                                    <span>{tab.label}</span>
                                    <span className="tabular rounded-full bg-primary px-1.5 py-0.5 text-xs font-semibold text-primary ring-1 ring-secondary">
                                        {formatNumber(tab.count)}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {activeQueueTab === "challenges" && (
                        data.approvalQueue.challenges.length === 0 ? (
                            <EmptyState
                                icon={CheckCircle}
                                title="Không có bài toán chờ duyệt"
                                description="Tất cả bài toán doanh nghiệp gửi lên đã được xem xét."
                                className="py-8"
                            />
                        ) : (
                            <ul className="divide-y divide-secondary">
                                {data.approvalQueue.challenges.slice(0, 8).map((item) => (
                                    <li
                                        key={item.id}
                                        className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                                    >
                                        <div className="flex min-w-0 flex-col gap-0.5">
                                            <Link
                                                href={`/school/reviews/${item.id}`}
                                                className="truncate text-sm font-semibold text-primary hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                            >
                                                {item.title}
                                            </Link>
                                            <p className="text-xs text-tertiary">
                                                {item.companyName} · Gửi lúc <span className="tabular">{formatDateTime(item.createdAt)}</span>
                                            </p>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-2">
                                            <WaitTimeBadge waitHours={item.waitHours} />
                                            <Button href={`/school/reviews/${item.id}`} color="secondary" size="sm">
                                                Xem & duyệt
                                            </Button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )
                    )}

                    {activeQueueTab === "companies" && (
                        data.approvalQueue.companies.length === 0 ? (
                            <EmptyState
                                icon={CheckCircle}
                                title="Không có doanh nghiệp chờ xác minh"
                                description="Các hồ sơ đăng ký doanh nghiệp mới đã được xử lý xong."
                                className="py-8"
                            />
                        ) : (
                            <ul className="divide-y divide-secondary">
                                {data.approvalQueue.companies.slice(0, 8).map((item) => (
                                    <li
                                        key={item.id}
                                        className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                                    >
                                        <div className="flex min-w-0 flex-col gap-0.5">
                                            <Link
                                                href={`/school/companies/${item.id}`}
                                                className="truncate text-sm font-semibold text-primary hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                            >
                                                {item.name}
                                            </Link>
                                            <p className="text-xs text-tertiary">
                                                Đăng ký lúc <span className="tabular">{formatDateTime(item.createdAt)}</span>
                                            </p>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-2">
                                            <WaitTimeBadge waitHours={item.waitHours} />
                                            <Button href={`/school/companies/${item.id}`} color="secondary" size="sm">
                                                Kiểm tra
                                            </Button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )
                    )}

                    {activeQueueTab === "appeals" && (
                        data.approvalQueue.appeals.length === 0 ? (
                            <EmptyState
                                icon={RefreshCcw01}
                                title="Không có yêu cầu phúc tra đang mở"
                                description="Mọi yêu cầu phúc tra từ sinh viên đã được giải quyết."
                                className="py-8"
                            />
                        ) : (
                            <ul className="divide-y divide-secondary">
                                {data.approvalQueue.appeals.slice(0, 8).map((item) => (
                                    <li
                                        key={item.id}
                                        className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                                    >
                                        <div className="flex min-w-0 flex-col gap-0.5">
                                            <Link
                                                href={`/school/appeals/${item.id}`}
                                                className="truncate text-sm font-semibold text-primary hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                            >
                                                {item.challengeTitle}
                                            </Link>
                                            <p className="text-xs text-tertiary">
                                                Gửi lúc <span className="tabular">{formatDateTime(item.createdAt)}</span>
                                            </p>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-2">
                                            <WaitTimeBadge waitHours={item.waitHours} />
                                            <Button href={`/school/appeals/${item.id}`} color="secondary" size="sm">
                                                Xử lý
                                            </Button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )
                    )}

                    {activeQueueTab === "reports" && (
                        data.approvalQueue.reports.length === 0 ? (
                            <EmptyState
                                icon={Flag02}
                                title="Không có báo cáo vi phạm đang mở"
                                description="Chưa ghi nhận báo cáo vi phạm nào cần xử lý."
                                className="py-8"
                            />
                        ) : (
                            <ul className="divide-y divide-secondary">
                                {data.approvalQueue.reports.slice(0, 8).map((item) => (
                                    <li
                                        key={item.id}
                                        className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                                    >
                                        <div className="flex min-w-0 flex-col gap-0.5">
                                            <Link
                                                href="/school/monitoring"
                                                className="truncate text-sm font-semibold text-primary hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                            >
                                                {item.challengeTitle}
                                            </Link>
                                            <p className="text-xs text-tertiary">
                                                Báo cáo lúc <span className="tabular">{formatDateTime(item.createdAt)}</span>
                                            </p>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-2">
                                            <WaitTimeBadge waitHours={item.waitHours} />
                                            <Button href="/school/monitoring" color="secondary" size="sm">
                                                Xem giám sát
                                            </Button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )
                    )}
                </section>

                {/* Doanh nghiệp trễ công bố kết quả */}
                <section
                    aria-labelledby="overdue-companies-heading"
                    className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary xl:col-span-5"
                >
                    <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-0.5">
                            <h2 id="overdue-companies-heading" className="text-md font-semibold text-primary">
                                Doanh nghiệp trễ kết quả
                            </h2>
                            <p className="text-sm text-tertiary">Các bài toán đã quá hạn công bố điểm cho sinh viên.</p>
                        </div>
                        <Button href="/school/monitoring" color="link-color" size="sm">
                            Giám sát
                        </Button>
                    </div>

                    {data.overdueResults.length === 0 ? (
                        <EmptyState
                            icon={CheckCircle}
                            title="Không có doanh nghiệp trễ hạn"
                            description="Tất cả bài toán đang chấm đều trong thời hạn công bố kết quả."
                            className="py-8"
                        />
                    ) : (
                        <ul className="divide-y divide-secondary">
                            {data.overdueResults.slice(0, 6).map((item) => (
                                <li key={item.challengeId} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex min-w-0 flex-col gap-0.5">
                                            <Link
                                                href={`/school/companies/${item.companyId}`}
                                                className="truncate text-sm font-semibold text-primary hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                            >
                                                {item.companyName}
                                            </Link>
                                            <Link
                                                href={`/school/reviews/${item.challengeId}`}
                                                className="truncate text-xs text-secondary hover:text-brand-secondary hover:underline"
                                            >
                                                {item.title}
                                            </Link>
                                        </div>
                                        <BadgeWithIcon color="error" size="sm" iconLeading={AlertCircle}>
                                            <span className="tabular">Trễ {formatNumber(item.overdueDays, 1)} ngày</span>
                                        </BadgeWithIcon>
                                    </div>
                                    <p className="tabular text-xs text-tertiary">
                                        Hạn công bố: {formatDateTime(item.resultsDueAt)}
                                    </p>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>

            {/* Hàng 3: Biểu đồ SV tham gia theo khoa + Xu hướng 6 tháng */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <div className="xl:col-span-6">
                    <BarChartCard
                        title="Sinh viên tham gia theo khoa"
                        description="So sánh số sinh viên đã ứng tuyển và số sinh viên được chọn giữa các khoa."
                        data={facultyChartData}
                        xKey="facultyName"
                        xLabel="Khoa"
                        series={[
                            { key: "participatingStudents", label: "Tham gia" },
                            { key: "selectedStudents", label: "Được tuyển" },
                        ]}
                    />
                </div>
                <div className="xl:col-span-6">
                    <LineChartCard
                        title="Xu hướng 6 tháng gần nhất"
                        description="Biến động số bài toán mới, lượt ứng tuyển và sinh viên được tuyển theo tháng."
                        data={trendChartData}
                        xKey="month"
                        xLabel="Tháng"
                        series={[
                            { key: "applicationsCount", label: "Đơn ứng tuyển" },
                            { key: "challengesCount", label: "Bài toán mới" },
                            { key: "selectedCount", label: "Được tuyển" },
                        ]}
                    />
                </div>
            </div>

            {/* Hàng 4: Kỹ năng được cần nhiều + Hoạt động gần đây */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <section
                    aria-labelledby="demanded-skills-heading"
                    className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary xl:col-span-5"
                >
                    <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-0.5">
                            <h2 id="demanded-skills-heading" className="text-md font-semibold text-primary">
                                Kỹ năng được doanh nghiệp cần nhiều
                            </h2>
                            <p className="text-sm text-tertiary">Top kỹ năng xuất hiện nhiều nhất trong các bài toán đang hoạt động.</p>
                        </div>
                    </div>

                    {data.topDemandedSkills.length === 0 ? (
                        <EmptyState
                            icon={FileCheck02}
                            title="Chưa có dữ liệu kỹ năng"
                            description="Dữ liệu sẽ xuất hiện khi có bài toán gắn kỹ năng yêu cầu."
                            className="py-6"
                        />
                    ) : (
                        <ul className="divide-y divide-secondary">
                            {data.topDemandedSkills.map((skill) => (
                                <li key={skill.skillId} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                                    <div className="flex min-w-0 flex-col">
                                        <span className="truncate text-sm font-medium text-primary">{skill.name}</span>
                                        <span className="text-xs text-tertiary">{skill.category}</span>
                                    </div>
                                    <Badge color="gray" size="sm">
                                        <span className="tabular">{formatNumber(skill.challengeCount)} bài toán</span>
                                    </Badge>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section
                    aria-labelledby="school-activity-heading"
                    className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary xl:col-span-7"
                >
                    <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-0.5">
                            <h2 id="school-activity-heading" className="text-md font-semibold text-primary">
                                Hoạt động gần đây
                            </h2>
                            <p className="text-sm text-tertiary">Các thao tác duyệt, xác minh và quản trị mới nhất trên hệ thống.</p>
                        </div>
                        <Button href="/school/admin" color="link-color" size="sm">
                            Nhật ký đầy đủ
                        </Button>
                    </div>

                    {data.recentActivity.length === 0 ? (
                        <EmptyState
                            icon={Clock}
                            title="Chưa có hoạt động nào"
                            description="Nhật ký thao tác gần đây sẽ được hiển thị tại đây."
                            className="py-6"
                        />
                    ) : (
                        <Timeline items={data.recentActivity} label="Hoạt động gần đây của hệ thống" />
                    )}
                </section>
            </div>
        </div>
    );
}
