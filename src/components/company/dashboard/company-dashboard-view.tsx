"use client";

import Link from "next/link";
import {
    AlertCircle,
    AlertTriangle,
    ArrowRight,
    Briefcase01,
    Calendar,
    CheckCircle,
    Clock,
    FileCheck02,
    Lock01,
    Plus,
    TrendDown01,
    TrendUp01,
    Users01,
} from "@untitledui/icons";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { FunnelCard, LineChartCard } from "@/components/shared/charts";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDateTime, formatNumber, timeLeft } from "@/lib/datetime";
import type { CompanyStatus, InterviewStatus } from "@/modules/common/enums";
import { cx } from "@/utils/cx";

export interface CompanyDashboardData {
    company: {
        id: string;
        name: string;
        slug: string;
        status: CompanyStatus;
    };
    kpis: {
        totalApplications: { total: number; current30d: number; previous30d: number };
        selectedCandidates: { total: number; current30d: number; previous30d: number };
        pendingGradingCount: number;
        overdueResultsCount: number;
    };
    funnel: {
        applied: number;
        shortlisted: number;
        submitted: number;
        graded: number;
        selected: number;
        current30d: {
            applied: number;
            shortlisted: number;
            submitted: number;
            graded: number;
            selected: number;
        };
        previous30d: {
            applied: number;
            shortlisted: number;
            submitted: number;
            graded: number;
            selected: number;
        };
    };
    dailyApplications: { date: string; count: number }[];
    pendingGrading: {
        totalCount: number;
        items: { challengeId: string; challengeTitle: string; pendingCount: number }[];
    };
    resultDeadlines: {
        challengeId: string;
        title: string;
        resultsDueAt: string | null;
        hoursLeft: number | null;
        daysLeft: number | null;
        overdue: boolean;
        warning: boolean;
    }[];
    challengeComparison: {
        challengeId: string;
        title: string;
        status: string;
        applicationsCount: number;
        shortlistedCount: number;
        submittedCount: number;
        selectedCount: number;
        submissionRate: number;
        avgScore: number | null;
        avgHiringDays: number | null;
    }[];
    actionItems: {
        kind: "PUBLISH_RESULTS" | "GRADE_SUBMISSIONS" | "REPLY_APPEAL" | "RESCHEDULE_INTERVIEW" | "FIX_CHALLENGE";
        title: string;
        entityId: string;
        challengeId: string;
        dueAt: string | null;
        urgent: boolean;
    }[];
    upcomingInterviews: {
        id: string;
        applicationId: string;
        challengeId: string;
        challengeTitle: string;
        studentId: string;
        studentName: string;
        studentCode: string | null;
        scheduledAt: string;
        durationMinutes: number;
        location: string;
        status: InterviewStatus;
        studentNote: string | null;
    }[];
}

function calcDelta(current: number, previous: number): number {
    if (previous === 0) return current > 0 ? 100 : 0;
    return ((current - previous) / previous) * 100;
}

function shortDayLabel(isoDay: string): string {
    const parts = isoDay.split("-");
    if (parts.length !== 3) return isoDay;
    return `${parts[2]}/${parts[1]}`;
}

function hrefForAction(item: CompanyDashboardData["actionItems"][number]): string {
    switch (item.kind) {
        case "PUBLISH_RESULTS":
        case "GRADE_SUBMISSIONS":
        case "REPLY_APPEAL":
        case "RESCHEDULE_INTERVIEW":
        case "FIX_CHALLENGE":
            return `/company/challenges/${item.challengeId}`;
    }
}

function actionKindLabel(kind: CompanyDashboardData["actionItems"][number]["kind"]): string {
    switch (kind) {
        case "PUBLISH_RESULTS":
            return "Công bố kết quả";
        case "GRADE_SUBMISSIONS":
            return "Chấm bài";
        case "REPLY_APPEAL":
            return "Phúc tra";
        case "RESCHEDULE_INTERVIEW":
            return "Đổi lịch phỏng vấn";
        case "FIX_CHALLENGE":
            return "Chỉnh sửa bài toán";
    }
}

export function CompanyDashboardView({ data }: { data: CompanyDashboardData }) {
    const isVerified = data.company.status === "VERIFIED";
    const isPostingLocked = data.kpis.overdueResultsCount > 0;
    const canCreateChallenge = isVerified && !isPostingLocked;

    const appsDelta = calcDelta(data.kpis.totalApplications.current30d, data.kpis.totalApplications.previous30d);
    const selectedDelta = calcDelta(data.kpis.selectedCandidates.current30d, data.kpis.selectedCandidates.previous30d);

    const funnelSteps = [
        { name: "Ứng tuyển", value: data.funnel.applied },
        { name: "Vào vòng làm bài", value: data.funnel.shortlisted },
        { name: "Đã nộp bài", value: data.funnel.submitted },
        { name: "Đã chấm", value: data.funnel.graded },
        { name: "Được chọn", value: data.funnel.selected },
    ];

    const funnelDeltas = [
        { label: "Ứng tuyển", cur: data.funnel.current30d.applied, prev: data.funnel.previous30d.applied },
        { label: "Vào làm bài", cur: data.funnel.current30d.shortlisted, prev: data.funnel.previous30d.shortlisted },
        { label: "Nộp bài", cur: data.funnel.current30d.submitted, prev: data.funnel.previous30d.submitted },
        { label: "Đã chấm", cur: data.funnel.current30d.graded, prev: data.funnel.previous30d.graded },
        { label: "Được chọn", cur: data.funnel.current30d.selected, prev: data.funnel.previous30d.selected },
    ];

    const dailyChartData = data.dailyApplications.map((d) => ({
        label: shortDayLabel(d.date),
        count: d.count,
    }));

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title={`Tổng quan · ${data.company.name}`}
                description="Theo dõi phễu ứng tuyển, tiến độ chấm bài, hạn công bố kết quả và lịch phỏng vấn sắp tới."
                badge={<StatusBadge kind="company" status={data.company.status} size="md" />}
                actions={
                    <>
                        <Button href="/company/reports" color="secondary" size="md">
                            Xem báo cáo
                        </Button>
                        {canCreateChallenge && (
                            <Button href="/company/challenges/new" color="primary" size="md" iconLeading={Plus}>
                                Tạo bài toán
                            </Button>
                        )}
                    </>
                }
            />

            {/* Banner chưa xác minh doanh nghiệp */}
            {!isVerified && (
                <div
                    role="status"
                    className="flex flex-col gap-4 rounded-xl bg-warning-primary p-4 ring-1 ring-warning_subtle sm:flex-row sm:items-center sm:justify-between"
                >
                    <div className="flex items-start gap-3">
                        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-fg-warning-primary" aria-hidden="true" />
                        <div className="flex flex-col gap-1">
                            <p className="text-sm font-semibold text-primary">
                                Doanh nghiệp chưa được xác minh — tính năng tạo bài toán đang tạm ẩn
                            </p>
                            <p className="text-sm text-secondary">
                                Hoàn thiện thông tin pháp lý và tải lên giấy phép kinh doanh để nhà trường xác minh trước khi đăng bài toán mới.
                            </p>
                        </div>
                    </div>
                    <Button href="/company/profile" color="secondary" size="sm" iconTrailing={ArrowRight} className="shrink-0 self-start sm:self-center">
                        Tới hồ sơ & xác minh
                    </Button>
                </div>
            )}

            {/* Banner khóa đăng bài do quá hạn công bố kết quả 14 ngày */}
            {isPostingLocked && (
                <div
                    role="alert"
                    className="flex flex-col gap-4 rounded-xl bg-error-primary p-4 ring-1 ring-error_subtle sm:flex-row sm:items-center sm:justify-between"
                >
                    <div className="flex items-start gap-3">
                        <Lock01 className="mt-0.5 size-5 shrink-0 text-fg-error-primary" aria-hidden="true" />
                        <div className="flex flex-col gap-1">
                            <p className="text-sm font-semibold text-primary">
                                Đã khóa đăng bài toán mới do có {formatNumber(data.kpis.overdueResultsCount)} bài toán quá hạn công bố kết quả (14 ngày)
                            </p>
                            <p className="text-sm text-secondary">
                                Vui lòng hoàn tất chấm điểm và công bố kết quả cho các bài toán trễ hạn để mở khóa lại quyền đăng bài.
                            </p>
                        </div>
                    </div>
                    <Button href="/company/challenges" color="secondary" size="sm" iconTrailing={ArrowRight} className="shrink-0 self-start sm:self-center">
                        Xử lý ngay
                    </Button>
                </div>
            )}

            {/* Hàng 1: Chỉ số tổng quan */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                    label="Tổng đơn ứng tuyển"
                    value={data.kpis.totalApplications.total}
                    delta={appsDelta}
                    deltaLabel="30 ngày qua so với kỳ trước"
                    icon={Users01}
                />
                <StatCard
                    label="Ứng viên được chọn"
                    value={data.kpis.selectedCandidates.total}
                    delta={selectedDelta}
                    deltaLabel="30 ngày qua so với kỳ trước"
                    icon={CheckCircle}
                />
                <StatCard
                    label="Bài làm chờ chấm"
                    value={data.kpis.pendingGradingCount}
                    icon={FileCheck02}
                    hint={
                        data.kpis.pendingGradingCount > 0
                            ? `Tại ${formatNumber(data.pendingGrading.items.length)} bài toán`
                            : "Không có bài tồn đọng"
                    }
                />
                <StatCard
                    label="Quá hạn công bố kết quả"
                    value={data.kpis.overdueResultsCount}
                    icon={AlertCircle}
                    hint={
                        data.kpis.overdueResultsCount > 0 ? (
                            <span className="font-medium text-error-primary">Đang khóa đăng bài toán mới</span>
                        ) : (
                            "Đúng cam kết 14 ngày"
                        )
                    }
                />
            </div>

            {/* Hàng 2: Việc cần xử lý + Hạn công bố kết quả & Bài chờ chấm */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <section
                    aria-labelledby="action-items-heading"
                    className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary xl:col-span-7"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-col gap-0.5">
                            <h2 id="action-items-heading" className="text-md font-semibold text-primary">
                                Việc cần xử lý
                            </h2>
                            <p className="text-sm text-tertiary">
                                Các công việc ưu tiên cần phản hồi hoặc hoàn tất đúng hạn.
                            </p>
                        </div>
                        <Button href="/company/challenges" color="link-color" size="sm" iconTrailing={ArrowRight}>
                            Quản lý bài toán
                        </Button>
                    </div>

                    {data.actionItems.length === 0 ? (
                        <EmptyState
                            icon={CheckCircle}
                            title="Không có việc tồn đọng"
                            description="Mọi bài toán, bài nộp và yêu cầu phỏng vấn đều đang đúng tiến độ."
                            className="py-8"
                        />
                    ) : (
                        <ul className="divide-y divide-secondary">
                            {data.actionItems.map((item) => (
                                <li
                                    key={`${item.kind}-${item.entityId}`}
                                    className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                                >
                                    <div className="flex min-w-0 flex-col gap-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <BadgeWithIcon
                                                color={item.urgent ? "error" : "warning"}
                                                size="sm"
                                                iconLeading={item.urgent ? AlertCircle : Clock}
                                            >
                                                {actionKindLabel(item.kind)}
                                            </BadgeWithIcon>
                                            {item.dueAt && (
                                                <span className={cx("tabular text-xs font-medium", item.urgent ? "text-error-primary" : "text-tertiary")}>
                                                    Hạn: {formatDateTime(item.dueAt)} ({timeLeft(item.dueAt)})
                                                </span>
                                            )}
                                        </div>
                                        <Link
                                            href={hrefForAction(item)}
                                            className="truncate text-sm font-semibold text-primary hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                        >
                                            {item.title}
                                        </Link>
                                    </div>
                                    <Button href={hrefForAction(item)} color="secondary" size="sm" className="shrink-0 self-start sm:self-center">
                                        Xử lý
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                {/* Hạn công bố kết quả 14 ngày & Bài chờ chấm */}
                <div className="flex flex-col gap-6 xl:col-span-5">
                    <section
                        aria-labelledby="result-deadlines-heading"
                        className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary"
                    >
                        <div className="flex flex-col gap-0.5">
                            <h2 id="result-deadlines-heading" className="text-md font-semibold text-primary">
                                Hạn công bố kết quả (14 ngày)
                            </h2>
                            <p className="text-sm text-tertiary">
                                Trễ hạn sẽ tự động khóa quyền đăng bài toán mới cho đến khi công bố xong.
                            </p>
                        </div>

                        {data.resultDeadlines.length === 0 ? (
                            <p className="py-2 text-sm text-tertiary">
                                Hiện không có bài toán nào đang ở giai đoạn chờ công bố kết quả.
                            </p>
                        ) : (
                            <ul className="divide-y divide-secondary">
                                {data.resultDeadlines.map((d) => (
                                    <li key={d.challengeId} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                                        <div className="flex items-start justify-between gap-2">
                                            <Link
                                                href={`/company/challenges/${d.challengeId}`}
                                                className="text-sm font-semibold text-primary hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                            >
                                                {d.title}
                                            </Link>
                                            {d.overdue ? (
                                                <BadgeWithIcon color="error" size="sm" iconLeading={AlertCircle}>
                                                    Quá hạn
                                                </BadgeWithIcon>
                                            ) : d.warning ? (
                                                <BadgeWithIcon color="warning" size="sm" iconLeading={AlertTriangle}>
                                                    Sắp đến hạn
                                                </BadgeWithIcon>
                                            ) : (
                                                <BadgeWithIcon color="success" size="sm" iconLeading={Clock}>
                                                    Còn hạn
                                                </BadgeWithIcon>
                                            )}
                                        </div>
                                        <p className="tabular text-xs text-tertiary">
                                            Hạn công bố: <span className="text-secondary">{formatDateTime(d.resultsDueAt)}</span> ·{" "}
                                            <span className={cx("font-medium", d.overdue ? "text-error-primary" : d.warning ? "text-warning-primary" : "text-secondary")}>
                                                {d.overdue ? "Đã quá hạn — khóa đăng bài" : timeLeft(d.resultsDueAt)}
                                            </span>
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    <section
                        aria-labelledby="pending-grading-heading"
                        className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <h2 id="pending-grading-heading" className="text-md font-semibold text-primary">
                                Bài làm chờ chấm
                            </h2>
                            <span className="tabular text-sm font-semibold text-secondary">
                                {formatNumber(data.pendingGrading.totalCount)} bài
                            </span>
                        </div>

                        {data.pendingGrading.items.length === 0 ? (
                            <p className="py-2 text-sm text-tertiary">Tất cả bài nộp đã được chấm điểm.</p>
                        ) : (
                            <ul className="divide-y divide-secondary">
                                {data.pendingGrading.items.map((item) => (
                                    <li key={item.challengeId} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                                        <Link
                                            href={`/company/challenges/${item.challengeId}`}
                                            className="truncate text-sm font-medium text-primary hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                        >
                                            {item.challengeTitle}
                                        </Link>
                                        <span className="tabular shrink-0 text-sm font-semibold text-brand-secondary">
                                            {formatNumber(item.pendingCount)} bài
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
            </div>

            {/* Hàng 3: Phễu ứng tuyển (so kỳ trước) + Đơn theo ngày 30 ngày */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <div className="flex flex-col gap-4 xl:col-span-5">
                    <FunnelCard
                        title="Phễu ứng tuyển"
                        description="Tổng số lượt qua từng vòng tuyển dụng và biến động 30 ngày gần nhất."
                        steps={funnelSteps}
                    />
                    <div className="rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary">
                        <p className="mb-3 text-xs font-semibold text-tertiary">So sánh 30 ngày qua với 30 ngày trước</p>
                        <ul className="divide-y divide-secondary">
                            {funnelDeltas.map((step) => {
                                const delta = calcDelta(step.cur, step.prev);
                                const isUp = delta > 0;
                                const isDown = delta < 0;
                                const DeltaIcon = isDown ? TrendDown01 : TrendUp01;
                                return (
                                    <li key={step.label} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0 text-sm">
                                        <span className="text-secondary">{step.label}</span>
                                        <div className="flex items-center gap-2 tabular">
                                            <span className="font-semibold text-primary">{formatNumber(step.cur)}</span>
                                            <span className="text-xs text-tertiary">(trước: {formatNumber(step.prev)})</span>
                                            {delta !== 0 && (
                                                <span
                                                    className={cx(
                                                        "inline-flex items-center gap-0.5 text-xs font-medium",
                                                        isUp ? "text-success-primary" : "text-error-primary",
                                                    )}
                                                >
                                                    <DeltaIcon className="size-3.5" aria-hidden="true" />
                                                    {isUp ? "+" : ""}
                                                    {formatNumber(delta, 0)}%
                                                </span>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                </div>

                <div className="flex flex-col gap-6 xl:col-span-7">
                    <LineChartCard
                        title="Đơn ứng tuyển theo ngày (30 ngày gần nhất)"
                        description="Số lượng đơn ứng tuyển mới vào tất cả bài toán của doanh nghiệp mỗi ngày."
                        data={dailyChartData}
                        xKey="label"
                        xLabel="Ngày"
                        series={[{ key: "count", label: "Đơn ứng tuyển" }]}
                        height={280}
                    />

                    {/* Lịch phỏng vấn sắp tới */}
                    <section
                        aria-labelledby="upcoming-interviews-heading"
                        className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-col gap-0.5">
                                <h2 id="upcoming-interviews-heading" className="text-md font-semibold text-primary">
                                    Lịch phỏng vấn sắp tới
                                </h2>
                                <p className="text-sm text-tertiary">Các buổi phỏng vấn đã lên lịch hoặc chờ ứng viên xác nhận.</p>
                            </div>
                        </div>

                        {data.upcomingInterviews.length === 0 ? (
                            <EmptyState
                                icon={Calendar}
                                title="Chưa có lịch phỏng vấn sắp tới"
                                description="Khi bạn đề xuất lịch phỏng vấn từ trang chấm bài, lịch hẹn sẽ xuất hiện tại đây."
                                className="py-6"
                            />
                        ) : (
                            <ul className="divide-y divide-secondary">
                                {data.upcomingInterviews.slice(0, 6).map((iv) => (
                                    <li key={iv.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                                        <div className="flex min-w-0 flex-col gap-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Link
                                                    href={`/company/challenges/${iv.challengeId}`}
                                                    className="truncate text-sm font-semibold text-primary hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                                >
                                                    {iv.studentName}
                                                    {iv.studentCode ? ` (${iv.studentCode})` : ""}
                                                </Link>
                                                <StatusBadge kind="interview" status={iv.status} size="sm" />
                                            </div>
                                            <p className="truncate text-sm text-tertiary">{iv.challengeTitle}</p>
                                            <p className="tabular text-xs text-secondary">
                                                {formatDateTime(iv.scheduledAt)} ({iv.durationMinutes} phút) · {iv.location}
                                            </p>
                                        </div>
                                        <Button href={`/company/challenges/${iv.challengeId}`} color="secondary" size="sm" className="shrink-0 self-start sm:self-center">
                                            Chi tiết
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
            </div>

            {/* Hàng 4: So sánh hiệu quả giữa các bài toán */}
            <section
                aria-labelledby="challenge-comparison-heading"
                className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary"
            >
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-col gap-0.5">
                        <h2 id="challenge-comparison-heading" className="text-md font-semibold text-primary">
                            So sánh hiệu quả giữa các bài toán
                        </h2>
                        <p className="text-sm text-tertiary">
                            Đối chiếu lượng đơn, tỷ lệ nộp bài, điểm trung bình và thời gian tuyển của tối đa 20 bài toán gần nhất.
                        </p>
                    </div>
                    <Button href="/company/challenges" color="link-color" size="sm" iconTrailing={ArrowRight}>
                        Xem toàn bộ bài toán
                    </Button>
                </div>

                {data.challengeComparison.length === 0 ? (
                    <EmptyState
                        icon={Briefcase01}
                        title="Chưa có bài toán nào"
                        description={
                            canCreateChallenge
                                ? "Tạo bài toán đầu tiên để bắt đầu tiếp nhận hồ sơ và đánh giá sinh viên PTIT."
                                : "Hoàn tất xác minh doanh nghiệp để tạo bài toán đầu tiên."
                        }
                        action={
                            canCreateChallenge ? (
                                <Button href="/company/challenges/new" color="primary" size="sm" iconLeading={Plus}>
                                    Tạo bài toán đầu tiên
                                </Button>
                            ) : (
                                <Button href="/company/profile" color="secondary" size="sm">
                                    Tới hồ sơ doanh nghiệp
                                </Button>
                            )
                        }
                        className="py-8"
                    />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-secondary text-xs font-medium text-tertiary">
                                    <th scope="col" className="py-3 pr-4">Bài toán</th>
                                    <th scope="col" className="px-3 py-3">Trạng thái</th>
                                    <th scope="col" className="px-3 py-3 text-right">Đơn ứng tuyển</th>
                                    <th scope="col" className="px-3 py-3 text-right">Vào làm bài</th>
                                    <th scope="col" className="px-3 py-3 text-right">Tỷ lệ nộp bài</th>
                                    <th scope="col" className="px-3 py-3 text-right">Điểm TB</th>
                                    <th scope="col" className="px-3 py-3 text-right">Được chọn</th>
                                    <th scope="col" className="py-3 pl-3 text-right">Thời gian tuyển</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-secondary">
                                {data.challengeComparison.map((row) => (
                                    <tr key={row.challengeId} className="hover:bg-primary_hover">
                                        <td className="py-3 pr-4">
                                            <Link
                                                href={`/company/challenges/${row.challengeId}`}
                                                className="font-medium text-primary hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                            >
                                                {row.title}
                                            </Link>
                                        </td>
                                        <td className="px-3 py-3">
                                            <StatusBadge kind="challenge" status={row.status} size="sm" />
                                        </td>
                                        <td className="tabular px-3 py-3 text-right text-secondary">
                                            {formatNumber(row.applicationsCount)}
                                        </td>
                                        <td className="tabular px-3 py-3 text-right text-secondary">
                                            {formatNumber(row.shortlistedCount)}
                                        </td>
                                        <td className="tabular px-3 py-3 text-right text-secondary">
                                            {formatNumber(row.submissionRate, 1)}%
                                        </td>
                                        <td className="tabular px-3 py-3 text-right text-secondary">
                                            {row.avgScore !== null ? `${formatNumber(row.avgScore, 2)}/10` : "—"}
                                        </td>
                                        <td className="tabular px-3 py-3 text-right font-semibold text-primary">
                                            {formatNumber(row.selectedCount)}
                                        </td>
                                        <td className="tabular py-3 pl-3 text-right text-secondary">
                                            {row.avgHiringDays !== null ? `${formatNumber(row.avgHiringDays, 1)} ngày` : "—"}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}
