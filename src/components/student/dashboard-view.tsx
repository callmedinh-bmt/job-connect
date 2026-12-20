"use client";

import { useState } from "react";
import Link from "next/link";
import {
    AlertCircle,
    ArrowRight,
    ArrowUpRight,
    Award01,
    Briefcase01,
    Calendar,
    CheckCircle,
    CheckVerified02,
    Clock,
    FileCheck02,
    Plus,
    TrendDown01,
    TrendUp01,
} from "@untitledui/icons";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { Badge, BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { TextArea } from "@/components/base/textarea/textarea";
import { AiScore } from "@/components/shared/ai-score";
import { RadarCard } from "@/components/shared/charts";
import { EmptyState } from "@/components/shared/empty-state";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Timeline } from "@/components/shared/timeline";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime, formatNumber, timeLeft } from "@/lib/datetime";
import type { ApplicationStatus, InterviewStatus, WorkMode } from "@/modules/common/enums";
import { APPLICATION_STATUS_LABEL, FIT_COMPONENT_LABEL, WORK_MODE_LABEL } from "@/modules/common/labels";
import type { MatchComponents, MatchExplanation } from "@/modules/matching/schema";
import { cx } from "@/utils/cx";

export interface StudentDashboardData {
    aiEnabled: boolean;
    profile: {
        completeness: number;
        parts: {
            basic: number;
            academic: number;
            goal: number;
            skills: number;
            projects: number;
            cv: number;
            github: number;
        };
        missing: string[];
        verified: boolean;
    };
    applications: {
        total: number;
        byStatus: Record<ApplicationStatus, number>;
        current30d: number;
        previous30d: number;
    };
    publishedResults: {
        current30d: number;
        previous30d: number;
    };
    nearestDeadlines: {
        applicationId: string;
        challengeId: string;
        challengeTitle: string;
        companyName: string;
        status: ApplicationStatus;
        submitDeadline: string | null;
        hoursLeft: number | null;
    }[];
    recommendations: {
        challengeId: string;
        title: string;
        companyName: string;
        workMode: string;
        location: string;
        applyDeadline: string | null;
        fitScore: number;
        label: string;
        components: MatchComponents;
        matchedSkills: string[];
        missingSkills: string[];
    }[];
    missingSkills: {
        skillId: string;
        name: string;
        category: string;
        demandCount: number;
    }[];
    scoresByCategory: {
        category: string;
        avgScore: number;
        count: number;
    }[];
    upcomingInterviews: {
        id: string;
        applicationId: string;
        challengeId: string;
        challengeTitle: string;
        companyId: string;
        companyName: string;
        scheduledAt: string;
        durationMinutes: number;
        location: string;
        status: InterviewStatus;
        studentNote: string | null;
    }[];
    recentActivity: {
        id: string;
        applicationId: string;
        challengeId: string;
        challengeTitle: string;
        fromStatus: ApplicationStatus | null;
        toStatus: ApplicationStatus;
        reason: string | null;
        createdAt: string;
    }[];
}

const DEFAULT_WEIGHTS: Record<keyof MatchComponents, number> = {
    required: 0.45,
    content: 0.3,
    preferred: 0.15,
    conditions: 0.1,
};

const ACTIVE_STATUS_ORDER: ApplicationStatus[] = [
    "SHORTLISTED",
    "SUBMITTED",
    "INTERVIEW",
    "APPLIED",
    "GRADED",
    "SELECTED",
    "NOT_SELECTED",
    "REJECTED",
    "FORFEITED",
    "WITHDRAWN",
];

function profileLinkForMissing(item: string): string {
    const lower = item.toLowerCase();
    if (lower.includes("kỹ năng")) return "/student/profile?tab=skills";
    if (lower.includes("dự án") || lower.includes("chứng chỉ")) return "/student/profile?tab=projects";
    if (lower.includes("cv")) return "/student/profile?tab=cvs";
    return "/student/profile?tab=academic";
}

function buildRecommendationExplanation(rec: StudentDashboardData["recommendations"][number]): MatchExplanation {
    const keys: (keyof MatchComponents)[] = ["required", "content", "preferred", "conditions"];
    const activeKeys = keys.filter((k) => rec.components[k] !== null);
    const totalWeight = activeKeys.reduce((sum, k) => sum + DEFAULT_WEIGHTS[k], 0) || 1;

    const components = keys.map((key) => ({
        key,
        label: FIT_COMPONENT_LABEL[key],
        score: rec.components[key],
        weight: rec.components[key] !== null ? DEFAULT_WEIGHTS[key] / totalWeight : DEFAULT_WEIGHTS[key],
    }));

    const actions: string[] = [];
    if (rec.missingSkills.length > 0) {
        actions.push(`Bổ sung hoặc cập nhật bằng chứng cho kỹ năng: ${rec.missingSkills.slice(0, 3).join(", ")}.`);
    }
    if ((rec.components.content ?? 100) < 70) {
        actions.push("Mô tả chi tiết hơn các dự án và mục tiêu nghề nghiệp trong hồ sơ.");
    }

    return {
        components,
        matchedSkills: rec.matchedSkills,
        missingSkills: rec.missingSkills,
        actions,
        missingData: [],
    };
}

function computeDeltaPercent(current: number, previous: number): number | undefined {
    if (previous === 0) return current > 0 ? 100 : 0;
    return ((current - previous) / previous) * 100;
}

export function StudentDashboardView({ data }: { data: StudentDashboardData }) {
    const toast = useToast();
    const [reportTarget, setReportTarget] = useState<{ challengeId: string; title: string } | null>(null);
    const [reportMessage, setReportMessage] = useState("");
    const [reportError, setReportError] = useState<string | null>(null);
    const [submittingReport, setSubmittingReport] = useState(false);

    const appsDelta = computeDeltaPercent(data.applications.current30d, data.applications.previous30d);
    const resultsDelta = computeDeltaPercent(data.publishedResults.current30d, data.publishedResults.previous30d);

    const statusRows = ACTIVE_STATUS_ORDER.map((status) => ({
        status,
        count: data.applications.byStatus[status] ?? 0,
        info: APPLICATION_STATUS_LABEL[status],
    })).filter((row) => row.count > 0);

    const radarData = data.scoresByCategory.map((s) => ({
        subject: s.category,
        value: s.avgScore,
    }));

    const timelineItems = data.recentActivity.map((act) => {
        const toLabel = APPLICATION_STATUS_LABEL[act.toStatus]?.label ?? act.toStatus;
        const fromLabel = act.fromStatus ? (APPLICATION_STATUS_LABEL[act.fromStatus]?.label ?? act.fromStatus) : null;
        return {
            id: act.id,
            title: fromLabel ? `${act.challengeTitle}: ${fromLabel} → ${toLabel}` : `${act.challengeTitle}: ${toLabel}`,
            at: act.createdAt,
            reason: act.reason,
        };
    });

    const handleSubmitReport = async () => {
        if (!reportTarget) return;
        const trimmed = reportMessage.trim();
        if (trimmed.length < 10) {
            setReportError("Nội dung phản hồi cần ít nhất 10 ký tự.");
            return;
        }
        setSubmittingReport(true);
        setReportError(null);
        try {
            await apiFetch("/api/v1/matching/feedback", {
                method: "POST",
                body: { challengeId: reportTarget.challengeId, message: trimmed },
            });
            toast.success("Đã gửi phản hồi về điểm AI gợi ý.");
            setReportTarget(null);
            setReportMessage("");
        } catch (err) {
            setReportError(describeError(err));
        } finally {
            setSubmittingReport(false);
        }
    };

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Tổng quan sinh viên"
                description="Theo dõi hạn nộp bài, tiến độ hồ sơ, bài toán phù hợp và lịch phỏng vấn sắp tới."
                badge={
                    data.profile.verified ? (
                        <BadgeWithIcon color="success" size="md" iconLeading={CheckVerified02}>
                            Đã xác minh sinh viên
                        </BadgeWithIcon>
                    ) : (
                        <BadgeWithIcon color="warning" size="md" iconLeading={AlertCircle}>
                            Chưa xác minh MSSV
                        </BadgeWithIcon>
                    )
                }
                actions={
                    <>
                        <Button href="/student/profile" color="secondary" size="md">
                            Cập nhật hồ sơ
                        </Button>
                        <Button href="/challenges" color="primary" size="md" iconTrailing={ArrowRight}>
                            Tìm bài toán
                        </Button>
                    </>
                }
            />

            {/* Hàng 1: Thứ bậc cao nhất — Hạn nộp & Tiến độ hồ sơ (trái) | Trạng thái đơn & Phỏng vấn (phải) */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <div className="flex flex-col gap-6 xl:col-span-7">
                    {/* Hạn nộp gần nhất */}
                    <section aria-labelledby="deadlines-heading" className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-col gap-0.5">
                                <h2 id="deadlines-heading" className="text-md font-semibold text-primary">
                                    Hạn nộp bài gần nhất
                                </h2>
                                <p className="text-sm text-tertiary">Các bài toán bạn đã vào vòng làm bài và sắp đến hạn nộp.</p>
                            </div>
                            <Button href="/student/applications" color="link-color" size="sm" iconTrailing={ArrowRight}>
                                Xem tất cả đơn
                            </Button>
                        </div>

                        {data.nearestDeadlines.length === 0 ? (
                            <EmptyState
                                icon={Clock}
                                title="Không có bài toán sắp đến hạn"
                                description="Khi bạn được chọn vào vòng làm bài, hạn nộp và nút vào không gian làm bài sẽ hiện tại đây."
                                action={
                                    <Button href="/challenges" color="secondary" size="sm">
                                        Khám phá bài toán đang mở
                                    </Button>
                                }
                                className="py-8"
                            />
                        ) : (
                            <ul className="divide-y divide-secondary">
                                {data.nearestDeadlines.map((item) => {
                                    const urgent = item.hoursLeft !== null && item.hoursLeft <= 48;
                                    return (
                                        <li key={item.applicationId} className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                                            <div className="flex min-w-0 flex-col gap-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <Link
                                                        href={`/student/applications/${item.applicationId}`}
                                                        className="truncate text-sm font-semibold text-primary hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                                    >
                                                        {item.challengeTitle}
                                                    </Link>
                                                    <StatusBadge kind="application" status={item.status} size="sm" />
                                                </div>
                                                <p className="text-sm text-tertiary">
                                                    {item.companyName} · Hạn nộp: <span className="tabular text-secondary">{formatDateTime(item.submitDeadline)}</span>
                                                </p>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-3">
                                                <BadgeWithIcon color={urgent ? "error" : "warning"} size="sm" iconLeading={Clock}>
                                                    <span className="tabular">{timeLeft(item.submitDeadline)}</span>
                                                </BadgeWithIcon>
                                                <Button href={`/student/applications/${item.applicationId}`} color="secondary" size="sm">
                                                    Vào làm bài
                                                </Button>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </section>

                    {/* Lịch phỏng vấn sắp tới */}
                    <section aria-labelledby="interviews-heading" className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                        <div className="flex items-center justify-between gap-2">
                            <h2 id="interviews-heading" className="text-md font-semibold text-primary">
                                Lịch phỏng vấn sắp tới
                            </h2>
                            <Button href="/student/interviews" color="link-color" size="sm">
                                Xem lịch
                            </Button>
                        </div>

                        {data.upcomingInterviews.length === 0 ? (
                            <EmptyState
                                icon={Calendar}
                                title="Chưa có lịch phỏng vấn"
                                description="Các lịch hẹn phỏng vấn từ doanh nghiệp sẽ hiển thị tại đây để bạn xác nhận."
                                className="py-6"
                            />
                        ) : (
                            <ul className="divide-y divide-secondary">
                                {data.upcomingInterviews.slice(0, 4).map((iv) => (
                                    <li key={iv.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                                        <div className="flex items-start justify-between gap-2">
                                            <Link
                                                href="/student/interviews"
                                                className="text-sm font-semibold text-primary hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                            >
                                                {iv.challengeTitle}
                                            </Link>
                                            <StatusBadge kind="interview" status={iv.status} size="sm" />
                                        </div>
                                        <p className="text-sm text-tertiary">{iv.companyName}</p>
                                        <p className="tabular text-xs text-secondary">
                                            {formatDateTime(iv.scheduledAt)} ({iv.durationMinutes} phút) · {iv.location}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>

                {/* Cột phải hàng 1: Đơn theo trạng thái + Lịch phỏng vấn */}
                <div className="flex flex-col gap-6 xl:col-span-5">
                    {/* Tổng hợp đơn ứng tuyển theo trạng thái */}
                    <section aria-labelledby="apps-summary-heading" className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                        <div className="flex items-center justify-between gap-2">
                            <h2 id="apps-summary-heading" className="text-md font-semibold text-primary">
                                Đơn ứng tuyển theo trạng thái
                            </h2>
                            <Button href="/student/applications" color="link-color" size="sm">
                                Quản lý đơn
                            </Button>
                        </div>

                        <div className="grid grid-cols-2 gap-4 border-b border-secondary pb-4">
                            <div className="flex flex-col gap-1">
                                <span className="text-sm text-tertiary">Tổng số đơn</span>
                                <span className="tabular text-display-xs font-semibold text-primary">{formatNumber(data.applications.total)}</span>
                                <DeltaLine current={data.applications.current30d} delta={appsDelta} unit="đơn trong 30 ngày" />
                            </div>
                            <div className="flex flex-col gap-1">
                                <span className="text-sm text-tertiary">Kết quả công bố (30 ngày)</span>
                                <span className="tabular text-display-xs font-semibold text-primary">{formatNumber(data.publishedResults.current30d)}</span>
                                <DeltaLine current={data.publishedResults.current30d} delta={resultsDelta} unit="so với 30 ngày trước" hideCount />
                            </div>
                        </div>

                        {statusRows.length === 0 ? (
                            <p className="py-2 text-sm text-tertiary">Bạn chưa ứng tuyển bài toán nào.</p>
                        ) : (
                            <ul className="flex flex-col gap-2">
                                {statusRows.map((row) => (
                                    <li key={row.status}>
                                        <Link
                                            href={`/student/applications?status=${row.status}`}
                                            className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 transition hover:bg-primary_hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                        >
                                            <StatusBadge kind="application" status={row.status} size="sm" />
                                            <span className="tabular text-sm font-semibold text-primary">{formatNumber(row.count)}</span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>


                    {/* Tiến độ hồ sơ */}
                    <section aria-labelledby="profile-progress-heading" className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                        <div className="flex items-start justify-between gap-4">
                            <div className="flex flex-col gap-0.5">
                                <h2 id="profile-progress-heading" className="text-md font-semibold text-primary">
                                    Tiến độ hoàn thiện hồ sơ
                                </h2>
                                <p className="text-sm text-tertiary">
                                    Hồ sơ đầy đủ giúp doanh nghiệp đánh giá chính xác hơn và tăng độ tin cậy của AI gợi ý.
                                </p>
                            </div>
                            <span className="tabular shrink-0 text-display-xs font-semibold text-primary">
                                {formatNumber(data.profile.completeness)}%
                            </span>
                        </div>

                        <div
                            role="progressbar"
                            aria-valuenow={data.profile.completeness}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label="Mức độ hoàn thiện hồ sơ"
                            className="h-2 w-full overflow-hidden rounded-full bg-tertiary"
                        >
                            <div
                                className="h-full rounded-full bg-brand-solid transition-all duration-200"
                                style={{ width: `${Math.min(100, Math.max(0, data.profile.completeness))}%` }}
                            />
                        </div>

                        {data.profile.missing.length === 0 ? (
                            <div className="flex items-center gap-2 text-sm text-success-primary">
                                <CheckCircle className="size-4 shrink-0 text-fg-success-secondary" aria-hidden="true" />
                                <span>Hồ sơ của bạn đã hoàn thiện đầy đủ các mục cần thiết.</span>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2">
                                <p className="text-xs font-medium text-tertiary">Cần bổ sung ({data.profile.missing.length} mục):</p>
                                <ul className="flex flex-col divide-y divide-secondary">
                                    {data.profile.missing.map((item) => (
                                        <li key={item} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                                            <span className="text-sm text-secondary">{item}</span>
                                            <Link
                                                href={profileLinkForMissing(item)}
                                                className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-brand-secondary hover:text-brand-secondary_hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                            >
                                                Bổ sung
                                                <ArrowUpRight className="size-4" aria-hidden="true" />
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </section>
                </div>
            </div>

            {/* Hàng 2: Bài toán phù hợp nhất (AI gợi ý) + Điểm trung bình theo nhóm tiêu chí */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <section aria-labelledby="recommendations-heading" className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary xl:col-span-7">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-col gap-0.5">
                            <h2 id="recommendations-heading" className="text-md font-semibold text-primary">
                                Bài toán phù hợp nhất
                            </h2>
                            <p className="text-sm text-tertiary">Gợi ý dựa trên kỹ năng, hồ sơ học tập và điều kiện làm việc của bạn.</p>
                        </div>
                        <Button href="/challenges" color="link-color" size="sm" iconTrailing={ArrowRight}>
                            Xem tất cả
                        </Button>
                    </div>

                    {!data.aiEnabled ? (
                        <AiScore score={null} status="disabled" />
                    ) : data.recommendations.length === 0 ? (
                        <EmptyState
                            icon={Briefcase01}
                            title="Chưa có bài toán gợi ý phù hợp"
                            description="Cập nhật thêm kỹ năng và mục tiêu nghề nghiệp để hệ thống tính độ phù hợp với các bài toán đang mở."
                            action={
                                <Button href="/student/profile?tab=skills" color="secondary" size="sm">
                                    Thêm kỹ năng ngay
                                </Button>
                            }
                            className="py-8"
                        />
                    ) : (
                        <ul className="divide-y divide-secondary">
                            {data.recommendations.map((rec) => {
                                const workModeLabel = WORK_MODE_LABEL[rec.workMode as WorkMode] ?? rec.workMode;
                                return (
                                    <li key={rec.challengeId} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
                                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                                            <div className="flex flex-col gap-0.5">
                                                <Link
                                                    href={`/challenges/${rec.challengeId}`}
                                                    className="text-md font-semibold text-primary hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                                >
                                                    {rec.title}
                                                </Link>
                                                <p className="text-sm text-tertiary">
                                                    {rec.companyName} · {workModeLabel}
                                                    {rec.location ? ` · ${rec.location}` : ""}
                                                    {rec.applyDeadline ? ` · Hạn nộp đơn ${timeLeft(rec.applyDeadline)}` : ""}
                                                </p>
                                            </div>

                                            {(rec.matchedSkills.length > 0 || rec.missingSkills.length > 0) && (
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    {rec.matchedSkills.slice(0, 4).map((skill) => (
                                                        <Badge key={`match-${skill}`} color="success" size="sm">
                                                            Có: {skill}
                                                        </Badge>
                                                    ))}
                                                    {rec.missingSkills.slice(0, 3).map((skill) => (
                                                        <Badge key={`miss-${skill}`} color="gray" size="sm">
                                                            Thiếu: {skill}
                                                        </Badge>
                                                    ))}
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex shrink-0 flex-row items-center justify-between gap-4 sm:flex-col sm:items-end">
                                            <AiScore
                                                score={rec.fitScore}
                                                size="sm"
                                                label={rec.label || "Phù hợp"}
                                                explanation={buildRecommendationExplanation(rec)}
                                                onReport={() => {
                                                    setReportTarget({ challengeId: rec.challengeId, title: rec.title });
                                                    setReportMessage("");
                                                    setReportError(null);
                                                }}
                                            />
                                            <Button href={`/challenges/${rec.challengeId}`} color="secondary" size="sm">
                                                Xem bài toán
                                            </Button>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>

                {/* Biểu đồ Radar điểm trung bình theo nhóm tiêu chí */}
                <div className="xl:col-span-5">
                    {radarData.length === 0 ? (
                        <section className="flex h-full flex-col justify-between gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary">
                            <div className="flex flex-col gap-0.5">
                                <h2 className="text-md font-semibold text-primary">Điểm trung bình theo nhóm tiêu chí</h2>
                                <p className="text-sm text-tertiary">Tổng hợp từ các bài làm đã được doanh nghiệp công bố kết quả.</p>
                            </div>
                            <EmptyState
                                icon={Award01}
                                title="Chưa có kết quả được công bố"
                                description="Sau khi hoàn thành bài toán và nhận điểm chấm, biểu đồ năng lực theo nhóm tiêu chí sẽ hiển thị tại đây."
                                action={
                                    <Button href="/student/results" color="secondary" size="sm">
                                        Xem trang kết quả
                                    </Button>
                                }
                                className="py-6"
                            />
                        </section>
                    ) : (
                        <RadarCard
                            title="Điểm trung bình theo nhóm tiêu chí"
                            description="Tổng hợp trên thang 10 từ các bài toán đã công bố kết quả."
                            data={radarData}
                            valueLabel="Điểm trung bình"
                            max={10}
                            className="h-full"
                        />
                    )}
                </div>
            </div>

            {/* Hàng 3: Kỹ năng thiếu hay gặp + Hoạt động gần đây */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <section aria-labelledby="missing-skills-heading" className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary xl:col-span-5">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-col gap-0.5">
                            <h2 id="missing-skills-heading" className="text-md font-semibold text-primary">
                                Kỹ năng thiếu hay gặp nhất
                            </h2>
                            <p className="text-sm text-tertiary">Xuất hiện nhiều trong các bài toán bạn đã ứng tuyển hoặc lưu.</p>
                        </div>
                    </div>

                    {data.missingSkills.length === 0 ? (
                        <EmptyState
                            icon={CheckCircle}
                            title="Không phát hiện kỹ năng còn thiếu"
                            description="Bạn đã có đủ các kỹ năng chính trong những bài toán quan tâm, hoặc chưa lưu/ứng tuyển bài toán nào."
                            className="py-6"
                        />
                    ) : (
                        <ul className="divide-y divide-secondary">
                            {data.missingSkills.map((skill) => (
                                <li key={skill.skillId} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                                    <div className="flex min-w-0 flex-col">
                                        <span className="truncate text-sm font-medium text-primary">{skill.name}</span>
                                        <span className="text-xs text-tertiary">
                                            {skill.category} · Xuất hiện ở <span className="tabular font-medium text-secondary">{formatNumber(skill.demandCount)}</span> bài toán
                                        </span>
                                    </div>
                                    <Button href="/student/profile?tab=skills" color="secondary" size="xs" iconLeading={Plus}>
                                        Thêm
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section aria-labelledby="activity-heading" className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary xl:col-span-7">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-col gap-0.5">
                            <h2 id="activity-heading" className="text-md font-semibold text-primary">
                                Hoạt động gần đây
                            </h2>
                            <p className="text-sm text-tertiary">Cập nhật trạng thái mới nhất của các đơn ứng tuyển.</p>
                        </div>
                        <Button href="/student/applications" color="link-color" size="sm">
                            Xem chi tiết
                        </Button>
                    </div>

                    {timelineItems.length === 0 ? (
                        <EmptyState
                            icon={FileCheck02}
                            title="Chưa có hoạt động nào"
                            description="Lịch sử chuyển trạng thái đơn ứng tuyển sẽ hiển thị tại đây."
                            className="py-6"
                        />
                    ) : (
                        <Timeline items={timelineItems} label="Hoạt động đơn ứng tuyển gần đây" />
                    )}
                </section>
            </div>

            {/* Dialog báo điểm AI chưa đúng */}
            <ModalOverlay isOpen={reportTarget !== null} onOpenChange={(open) => !submittingReport && !open && setReportTarget(null)} isDismissable={!submittingReport}>
                <Modal className="sm:max-w-lg">
                    <Dialog aria-label="Báo điểm AI chưa đúng">
                        <div className="flex w-full flex-col gap-4 p-6">
                            <div className="flex flex-col gap-1">
                                <h2 className="text-lg font-semibold text-primary">Báo điểm AI chưa đúng</h2>
                                <p className="text-sm text-tertiary">
                                    Bài toán: <span className="font-medium text-secondary">{reportTarget?.title}</span>. Phản hồi của bạn giúp nhà trường hiệu chỉnh thuật toán gợi ý.
                                </p>
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <TextArea
                                    label="Mô tả lý do bạn thấy điểm chưa hợp lý"
                                    placeholder="Ví dụ: Hồ sơ của tôi đã có dự án React nhưng hệ thống chưa tính kỹ năng liên quan..."
                                    rows={4}
                                    value={reportMessage}
                                    onChange={(val) => {
                                        setReportMessage(val);
                                        if (reportError) setReportError(null);
                                    }}
                                    isInvalid={Boolean(reportError)}
                                />
                                <div className="flex items-center justify-between gap-2">
                                    <FieldError message={reportError} />
                                    <CharCounter value={reportMessage} max={2000} className="ml-auto" />
                                </div>
                            </div>
                            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                                <Button color="secondary" size="md" isDisabled={submittingReport} onClick={() => setReportTarget(null)}>
                                    Hủy
                                </Button>
                                <Button color="primary" size="md" isLoading={submittingReport} onClick={handleSubmitReport}>
                                    Gửi phản hồi
                                </Button>
                            </div>
                        </div>
                    </Dialog>
                </Modal>
            </ModalOverlay>
        </div>
    );
}

function DeltaLine({ current, delta, unit, hideCount }: { current: number; delta?: number; unit: string; hideCount?: boolean }) {
    const isUp = delta !== undefined && delta > 0;
    const isDown = delta !== undefined && delta < 0;
    const Icon = isDown ? TrendDown01 : TrendUp01;

    return (
        <p className="flex flex-wrap items-center gap-1 text-xs text-tertiary">
            {!hideCount && <span className="tabular font-medium text-secondary">+{formatNumber(current)}</span>}
            {delta !== undefined && delta !== 0 && (
                <span className={cx("inline-flex items-center gap-0.5 tabular font-medium", isUp ? "text-success-primary" : "text-error-primary")}>
                    <Icon className="size-3.5" aria-hidden="true" />
                    {isUp ? "+" : ""}
                    {formatNumber(delta, 0)}%
                </span>
            )}
            <span>{unit}</span>
        </p>
    );
}
