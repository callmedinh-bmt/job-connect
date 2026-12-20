"use client";

import { useCallback, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    AlertTriangle,
    ArrowLeft,
    Award01,
    CheckCircle,
    Flag01,
    Lock01,
    RefreshCcw01,
} from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { TextArea } from "@/components/base/textarea/textarea";
import { HistogramCard, RadarCard } from "@/components/shared/charts";
import { FieldError } from "@/components/shared/field-error";
import { CharCounter } from "@/components/shared/form-section";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { ApiError, apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import type { AppealStatus, ApplicationStatus } from "@/modules/common/enums";
import { CountdownBadge } from "./countdown-badge";

export interface ResultBreakdownItem {
    criterionId: string;
    name: string;
    weight: number;
    category: string;
    avg: number;
    comments: string[];
}

export interface ScoreDistributionBin {
    range: string;
    min: number;
    max: number;
    count: number;
}

export interface StudentResultPayload {
    applicationId: string;
    challengeId: string;
    challengeTitle: string;
    status: ApplicationStatus;
    total: number;
    rank: number | null;
    totalSubmissions: number;
    averageTotal: number;
    feedback: string;
    gradersCount: number;
    publishedAt: string;
    breakdown: ResultBreakdownItem[];
    distribution: ScoreDistributionBin[];
}

export interface StudentAppealInfo {
    id: string;
    reason: string;
    status: AppealStatus;
    companyReply: string | null;
    resolution: string | null;
    resolvedAt: string | null;
    createdAt: string;
}

export interface ResultDetailViewProps {
    initialResult: StudentResultPayload;
    companyName: string;
    /** Điểm trung bình ẩn danh của từng tiêu chí (criterionId -> avg). */
    criterionAverages: Record<string, number>;
    appeal: StudentAppealInfo | null;
    appealDeadlineIso: string;
    appealWindowDays: number;
    serverNowIso: string;
}

function findUserBucketRange(total: number, bins: ScoreDistributionBin[]): string {
    const idx = Math.min(bins.length - 1, Math.max(0, Math.floor(total)));
    return bins[idx]?.range ?? `${Math.floor(total)}-${Math.floor(total) + 1}`;
}

export function ResultDetailView({
    initialResult,
    companyName,
    criterionAverages,
    appeal: initialAppeal,
    appealDeadlineIso,
    appealWindowDays,
    serverNowIso,
}: ResultDetailViewProps) {
    const router = useRouter();
    const toast = useToast();

    const [result, setResult] = useState<StudentResultPayload>(initialResult);
    const [appeal, setAppeal] = useState<StudentAppealInfo | null>(initialAppeal);
    const [refreshing, setRefreshing] = useState(false);

    const [reason, setReason] = useState("");
    const [submittingAppeal, setSubmittingAppeal] = useState(false);
    const [reasonError, setReasonError] = useState<string | null>(null);
    const [appealExpired, setAppealExpired] = useState(
        Date.parse(appealDeadlineIso) <= Date.parse(serverNowIso),
    );

    const handleRefreshResult = async () => {
        setRefreshing(true);
        try {
            const fresh = await apiFetch<StudentResultPayload>(
                `/api/v1/grading/applications/${result.applicationId}/result`,
            );
            setResult(fresh);
            toast.info("Đã cập nhật kết quả mới nhất.");
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setRefreshing(false);
        }
    };

    const handleAppealExpire = useCallback(() => {
        setAppealExpired(true);
    }, []);

    const handleAppealSubmit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (appealExpired || submittingAppeal || appeal) return;

        const trimmed = reason.trim();
        if (trimmed.length === 0) {
            setReasonError("Vui lòng nhập lý do phúc tra cụ thể theo từng tiêu chí.");
            return;
        }
        if (trimmed.length > 3000) {
            setReasonError("Lý do phúc tra không được vượt quá 3000 ký tự.");
            return;
        }

        setReasonError(null);
        setSubmittingAppeal(true);
        try {
            const created = await apiFetch<{ id: string }>(
                `/api/v1/grading/applications/${result.applicationId}/appeals`,
                {
                    method: "POST",
                    body: { reason: trimmed },
                },
            );
            setAppeal({
                id: created.id,
                reason: trimmed,
                status: "OPEN",
                companyReply: null,
                resolution: null,
                resolvedAt: null,
                createdAt: new Date().toISOString(),
            });
            setReason("");
            toast.success("Đã gửi yêu cầu phúc tra. Doanh nghiệp và nhà trường đã được thông báo.");
            router.refresh();
        } catch (err) {
            if (err instanceof ApiError && err.fields.reason) {
                setReasonError(err.fields.reason);
            } else {
                setReasonError(describeError(err));
            }
        } finally {
            setSubmittingAppeal(false);
        }
    };

    const radarData = result.breakdown.map((b) => ({
        subject: b.name.length > 22 ? `${b.name.slice(0, 21)}…` : b.name,
        value: b.avg,
        compare: criterionAverages[b.criterionId],
    }));

    const myRange = findUserBucketRange(result.total, result.distribution);
    const histogramData = result.distribution.map((bin) => ({
        bucket: bin.range === myRange ? `${bin.range} ★` : bin.range,
        count: bin.count,
    }));

    const deltaFromAvg = result.total - result.averageTotal;

    return (
        <div className="flex flex-col gap-6">
            <div>
                <Link
                    href="/student/results"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-tertiary transition hover:text-primary"
                >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    Quay lại danh sách kết quả
                </Link>
            </div>

            <PageHeader
                title={`Kết quả: ${result.challengeTitle}`}
                description={`${companyName} · Công bố lúc ${formatDateTime(result.publishedAt)}`}
                badge={<StatusBadge kind="application" status={result.status} />}
                actions={
                    <Button
                        color="secondary"
                        size="sm"
                        iconLeading={RefreshCcw01}
                        isLoading={refreshing}
                        onClick={handleRefreshResult}
                    >
                        Cập nhật
                    </Button>
                }
            />

            {/* Tóm tắt điểm & thứ hạng (không dùng hero-metric lặp lại, trình bày dạng bảng chỉ số gọn) */}
            <section
                aria-label="Tóm tắt kết quả chấm điểm"
                className="grid grid-cols-2 gap-4 rounded-xl bg-primary p-5 ring-1 ring-secondary lg:grid-cols-4"
            >
                <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-tertiary">Tổng điểm của bạn</span>
                    <p className="tabular text-2xl font-semibold text-primary">
                        {formatNumber(result.total, 2)}
                        <span className="text-sm font-normal text-tertiary"> / 10</span>
                    </p>
                    <span className="tabular text-xs text-tertiary">
                        {deltaFromAvg >= 0 ? "+" : ""}
                        {formatNumber(deltaFromAvg, 2)} so với trung bình ({formatNumber(result.averageTotal, 2)})
                    </span>
                </div>

                <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-tertiary">Thứ hạng</span>
                    <p className="tabular text-2xl font-semibold text-primary">
                        {result.rank !== null ? `#${result.rank}` : "—"}
                        <span className="text-sm font-normal text-tertiary">
                            {" "}
                            / {formatNumber(result.totalSubmissions)} bài
                        </span>
                    </p>
                    <span className="text-xs text-tertiary">Xếp hạng ẩn danh theo tổng điểm</span>
                </div>

                <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-tertiary">Hội đồng chấm</span>
                    <p className="tabular text-2xl font-semibold text-primary">
                        {formatNumber(result.gradersCount)}
                        <span className="text-sm font-normal text-tertiary"> người chấm</span>
                    </p>
                    <span className="text-xs text-tertiary">Điểm trung bình có trọng số</span>
                </div>

                <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-tertiary">Vị trí phân bố</span>
                    <p className="tabular text-2xl font-semibold text-brand-secondary">{myRange}</p>
                    <span className="text-xs text-tertiary">Khoảng điểm của bạn trên biểu đồ</span>
                </div>
            </section>

            {/* Biểu đồ so sánh & phân bố ẩn danh */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <RadarCard
                    title="So sánh theo tiêu chí"
                    description="Đối chiếu điểm từng tiêu chí của bạn với điểm trung bình ẩn danh của bài toán."
                    data={radarData}
                    valueLabel="Điểm của bạn"
                    compareLabel="Trung bình bài toán"
                    max={10}
                />
                <HistogramCard
                    title="Phân bố điểm ẩn danh"
                    description={`Tổng ${formatNumber(result.totalSubmissions)} bài nộp. Cột đánh dấu ★ là khoảng điểm của bạn (${myRange}, ${formatNumber(result.total, 2)} điểm).`}
                    data={histogramData}
                    countLabel="Số bài nộp"
                />
            </div>

            {/* Bảng điểm từng tiêu chí + nhận xét */}
            <section className="overflow-hidden rounded-xl bg-primary ring-1 ring-secondary">
                <div className="border-b border-secondary px-5 py-4">
                    <h2 className="text-md font-semibold text-primary">Chi tiết điểm từng tiêu chí</h2>
                    <p className="text-sm text-tertiary">
                        Chỉ hiển thị điểm và nhận xét cho bài làm của bạn, không hiển thị thông tin thí sinh khác.
                    </p>
                </div>

                <div className="divide-y divide-secondary">
                    {result.breakdown.map((item) => {
                        const avgAll = criterionAverages[item.criterionId];
                        return (
                            <div key={item.criterionId} className="flex flex-col gap-2 p-5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h3 className="text-sm font-semibold text-primary">{item.name}</h3>
                                        <Badge color="gray" size="sm">
                                            {item.category}
                                        </Badge>
                                        <span className="tabular text-xs text-tertiary">
                                            Trọng số {formatNumber(item.weight)}%
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        {avgAll !== undefined && (
                                            <span className="tabular text-xs text-tertiary">
                                                TB chung: {formatNumber(avgAll, 2)}
                                            </span>
                                        )}
                                        <span className="tabular text-md font-semibold text-primary">
                                            {formatNumber(item.avg, 2)} / 10
                                        </span>
                                    </div>
                                </div>

                                {item.comments.length > 0 ? (
                                    <ul className="list-disc pl-5 text-sm text-secondary marker:text-tertiary">
                                        {item.comments.map((comment, idx) => (
                                            <li key={idx} className="py-0.5">
                                                {comment}
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="text-xs text-tertiary">Không có nhận xét riêng cho tiêu chí này.</p>
                                )}
                            </div>
                        );
                    })}
                </div>

                {result.feedback && (
                    <div className="border-t border-secondary bg-secondary/50 p-5">
                        <h3 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-primary">
                            <Award01 className="size-4 text-fg-brand-primary" aria-hidden="true" />
                            Nhận xét tổng quát của hội đồng
                        </h3>
                        <p className="whitespace-pre-wrap text-sm text-secondary">{result.feedback}</p>
                    </div>
                )}
            </section>

            {/* Phúc tra */}
            <section className="flex flex-col gap-4 rounded-xl bg-primary p-5 ring-1 ring-secondary">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-col gap-1">
                        <h2 className="flex items-center gap-2 text-md font-semibold text-primary">
                            <Flag01 className="size-4 text-fg-quaternary" aria-hidden="true" />
                            Yêu cầu phúc tra kết quả
                        </h2>
                        <p className="text-sm text-tertiary">
                            Bạn có thể gửi phúc tra một lần trong vòng {appealWindowDays} ngày kể từ khi công bố kết quả
                            (hạn chót: {formatDateTime(appealDeadlineIso)}).
                        </p>
                    </div>
                    {!appeal && (
                        <CountdownBadge
                            deadlineIso={appealDeadlineIso}
                            serverNowIso={serverNowIso}
                            prefix="Hạn phúc tra"
                            onExpire={handleAppealExpire}
                        />
                    )}
                </div>

                {appeal ? (
                    <div className="flex flex-col gap-4 rounded-lg bg-secondary/60 p-4 ring-1 ring-secondary">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <StatusBadge kind="appeal" status={appeal.status} />
                            <span className="tabular text-xs text-tertiary">
                                Gửi lúc {formatDateTime(appeal.createdAt)}
                            </span>
                        </div>

                        <div className="flex flex-col gap-1">
                            <span className="text-xs font-medium text-tertiary">Lý do bạn đã gửi</span>
                            <p className="whitespace-pre-wrap text-sm text-primary">{appeal.reason}</p>
                        </div>

                        {appeal.companyReply && (
                            <div className="flex flex-col gap-1 border-t border-secondary pt-3">
                                <span className="text-xs font-medium text-tertiary">Phản hồi từ doanh nghiệp</span>
                                <p className="whitespace-pre-wrap text-sm text-secondary">{appeal.companyReply}</p>
                            </div>
                        )}

                        {appeal.resolution && (
                            <div className="flex flex-col gap-1 border-t border-secondary pt-3">
                                <span className="flex items-center gap-1.5 text-xs font-medium text-fg-success-secondary">
                                    <CheckCircle className="size-3.5" aria-hidden="true" />
                                    Quyết định cuối cùng của nhà trường
                                    {appeal.resolvedAt ? ` (${formatDateTime(appeal.resolvedAt)})` : ""}
                                </span>
                                <p className="whitespace-pre-wrap text-sm text-primary">{appeal.resolution}</p>
                            </div>
                        )}
                    </div>
                ) : appealExpired ? (
                    <div
                        role="status"
                        className="flex items-start gap-2.5 rounded-lg bg-secondary p-4 text-sm text-secondary"
                    >
                        <Lock01 className="mt-0.5 size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                        <span>
                            Đã quá thời hạn {appealWindowDays} ngày gửi yêu cầu phúc tra cho bài toán này.
                        </span>
                    </div>
                ) : (
                    <form onSubmit={handleAppealSubmit} noValidate className="flex flex-col gap-3">
                        <TextArea
                            label="Lý do yêu cầu phúc tra"
                            placeholder="Nêu rõ tiêu chí bạn muốn xem xét lại và dẫn chứng cụ thể trong bài nộp..."
                            rows={4}
                            value={reason}
                            onChange={setReason}
                            isInvalid={Boolean(reasonError)}
                        />
                        <div className="flex items-center justify-between gap-2">
                            <FieldError message={reasonError} />
                            <CharCounter value={reason} max={3000} className="ml-auto" />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <p className="flex items-center gap-1.5 text-xs text-tertiary">
                                <AlertTriangle className="size-3.5 text-fg-warning-secondary" aria-hidden="true" />
                                Mỗi bài nộp chỉ được gửi yêu cầu phúc tra một lần.
                            </p>
                            <Button type="submit" color="primary" size="md" isLoading={submittingAppeal}>
                                Gửi yêu cầu phúc tra
                            </Button>
                        </div>
                    </form>
                )}
            </section>
        </div>
    );
}
