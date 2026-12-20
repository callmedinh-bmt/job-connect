"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Award01, BarChart01, Calendar, Clock, FilterLines, RefreshCcw01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { FunnelCard, HistogramCard } from "@/components/shared/charts";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { ExportButton } from "@/components/shared/export-button";
import { FieldError } from "@/components/shared/field-error";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { formatDate, formatNumber } from "@/lib/datetime";

export interface CompanyReportData {
    period: { from: string; to: string };
    hiringTime: {
        avgDays: number | null;
        minDays: number | null;
        maxDays: number | null;
        sampleSize: number;
    };
    stageConversion: {
        applied: number;
        shortlisted: number;
        submitted: number;
        graded: number;
        interview: number;
        selected: number;
        rates: {
            shortlistRate: number;
            submissionRate: number;
            gradedRate: number;
            interviewRate: number;
            selectionRate: number;
        };
    };
    scoreDistribution: { range: string; min: number; max: number; count: number }[];
    avgScore: number | null;
    totalGraded: number;
}

interface CompanyReportsViewProps {
    data: CompanyReportData | null;
    initialFrom: string;
    initialTo: string;
    rangeError?: string | null;
}

function toInputDate(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

export function CompanyReportsView({
    data,
    initialFrom,
    initialTo,
    rangeError,
}: CompanyReportsViewProps) {
    const router = useRouter();
    const [fromInput, setFromInput] = useState(initialFrom);
    const [toInput, setToInput] = useState(initialTo);
    const [validationError, setValidationError] = useState<string | null>(null);

    const navigateRange = (nextFrom: string, nextTo: string) => {
        if (nextFrom && nextTo && nextFrom > nextTo) {
            setValidationError("Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.");
            return;
        }
        setValidationError(null);
        const params = new URLSearchParams();
        if (nextFrom) params.set("from", nextFrom);
        if (nextTo) params.set("to", nextTo);
        router.push(`/company/reports?${params.toString()}`);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        navigateRange(fromInput, toInput);
    };

    const applyPreset = (days: number) => {
        const end = new Date();
        const start = new Date(end.getTime() - days * 86_400_000);
        const f = toInputDate(start);
        const t = toInputDate(end);
        setFromInput(f);
        setToInput(t);
        navigateRange(f, t);
    };

    const funnelSteps = data
        ? [
              { name: "Ứng tuyển", value: data.stageConversion.applied },
              { name: "Vào làm bài", value: data.stageConversion.shortlisted },
              { name: "Đã nộp bài", value: data.stageConversion.submitted },
              { name: "Đã chấm", value: data.stageConversion.graded },
              { name: "Phỏng vấn", value: data.stageConversion.interview },
              { name: "Được chọn", value: data.stageConversion.selected },
          ]
        : [];

    const histogramData = data
        ? data.scoreDistribution.map((b) => ({
              bucket: b.range,
              count: b.count,
          }))
        : [];

    const stageRows = data
        ? [
              { label: "Ứng tuyển → Vào vòng làm bài", rate: data.stageConversion.rates.shortlistRate, detail: `${formatNumber(data.stageConversion.shortlisted)} / ${formatNumber(data.stageConversion.applied)}` },
              { label: "Vào vòng làm bài → Nộp bài", rate: data.stageConversion.rates.submissionRate, detail: `${formatNumber(data.stageConversion.submitted)} / ${formatNumber(data.stageConversion.shortlisted)}` },
              { label: "Nộp bài → Đã chấm", rate: data.stageConversion.rates.gradedRate, detail: `${formatNumber(data.stageConversion.graded)} / ${formatNumber(data.stageConversion.submitted)}` },
              { label: "Đã chấm → Phỏng vấn", rate: data.stageConversion.rates.interviewRate, detail: `${formatNumber(data.stageConversion.interview)} / ${formatNumber(data.stageConversion.graded)}` },
              { label: "Tổng tỷ lệ tuyển chọn (Được chọn / Ứng tuyển)", rate: data.stageConversion.rates.selectionRate, detail: `${formatNumber(data.stageConversion.selected)} / ${formatNumber(data.stageConversion.applied)}` },
          ]
        : [];

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Báo cáo tuyển dụng"
                description="Phân tích thời gian tuyển trung bình, tỷ lệ chuyển đổi qua từng vòng và phân bố điểm bài làm theo khoảng thời gian."
                actions={
                    <ExportButton
                        kind="report-term"
                        params={{
                            from: data?.period.from ?? initialFrom,
                            to: data?.period.to ?? initialTo,
                        }}
                        label="Xuất Excel"
                        isDisabled={!data}
                    />
                }
            />

            {/* Thanh lọc theo khoảng ngày (lưu trên URL) */}
            <form
                onSubmit={handleSubmit}
                className="flex flex-col gap-4 rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary"
            >
                <div className="flex flex-wrap items-end gap-4">
                    <div className="flex flex-col gap-1.5">
                        <label htmlFor="report-from" className="text-xs font-medium text-secondary">
                            Từ ngày
                        </label>
                        <input
                            id="report-from"
                            type="date"
                            value={fromInput}
                            onChange={(e) => {
                                setFromInput(e.target.value);
                                if (validationError) setValidationError(null);
                            }}
                            className="rounded-lg bg-primary px-3 py-2 text-sm text-primary shadow-xs ring-1 ring-primary ring-inset focus:ring-2 focus:ring-brand focus:outline-hidden"
                        />
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <label htmlFor="report-to" className="text-xs font-medium text-secondary">
                            Đến ngày
                        </label>
                        <input
                            id="report-to"
                            type="date"
                            value={toInput}
                            onChange={(e) => {
                                setToInput(e.target.value);
                                if (validationError) setValidationError(null);
                            }}
                            className="rounded-lg bg-primary px-3 py-2 text-sm text-primary shadow-xs ring-1 ring-primary ring-inset focus:ring-2 focus:ring-brand focus:outline-hidden"
                        />
                    </div>
                    <Button type="submit" color="primary" size="md" iconLeading={FilterLines}>
                        Áp dụng
                    </Button>

                    <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                        <span className="text-xs text-tertiary">Nhanh:</span>
                        <Button type="button" color="secondary" size="sm" onClick={() => applyPreset(30)}>
                            30 ngày
                        </Button>
                        <Button type="button" color="secondary" size="sm" onClick={() => applyPreset(90)}>
                            90 ngày
                        </Button>
                        <Button type="button" color="secondary" size="sm" onClick={() => applyPreset(180)}>
                            6 tháng
                        </Button>
                        <Button type="button" color="secondary" size="sm" onClick={() => applyPreset(365)}>
                            1 năm
                        </Button>
                    </div>
                </div>

                {validationError && <FieldError message={validationError} />}
                {data && (
                    <p className="flex items-center gap-1.5 text-xs text-tertiary">
                        <Calendar className="size-3.5" aria-hidden="true" />
                        <span>
                            Kỳ báo cáo: <span className="tabular font-medium text-secondary">{formatDate(data.period.from)}</span> –{" "}
                            <span className="tabular font-medium text-secondary">{formatDate(data.period.to)}</span>
                        </span>
                    </p>
                )}
            </form>

            {rangeError || !data ? (
                <ErrorState
                    title="Khoảng thời gian báo cáo không hợp lệ"
                    message={rangeError ?? "Không thể tải dữ liệu báo cáo cho khoảng ngày đã chọn."}
                    onRetry={() => applyPreset(90)}
                />
            ) : data.stageConversion.applied === 0 && data.totalGraded === 0 ? (
                <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
                    <EmptyState
                        icon={BarChart01}
                        title="Chưa có dữ liệu trong khoảng thời gian này"
                        description="Không ghi nhận đơn ứng tuyển hoặc bài chấm nào trong kỳ đã chọn. Hãy mở rộng khoảng ngày để xem tổng hợp."
                        action={
                            <Button type="button" color="secondary" size="sm" iconLeading={RefreshCcw01} onClick={() => applyPreset(365)}>
                                Xem 1 năm gần nhất
                            </Button>
                        }
                    />
                </div>
            ) : (
                <>
                    {/* KPI thời gian tuyển & điểm trung bình */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <StatCard
                            label="Thời gian tuyển trung bình"
                            value={data.hiringTime.avgDays !== null ? `${formatNumber(data.hiringTime.avgDays, 1)} ngày` : "—"}
                            icon={Clock}
                            hint={
                                data.hiringTime.sampleSize > 0
                                    ? `Tính từ ${formatNumber(data.hiringTime.sampleSize)} ứng viên được chọn`
                                    : "Chưa có ứng viên được chọn trong kỳ"
                            }
                        />
                        <StatCard
                            label="Tuyển nhanh nhất"
                            value={data.hiringTime.minDays !== null ? `${formatNumber(data.hiringTime.minDays, 1)} ngày` : "—"}
                            icon={Clock}
                            hint="Từ lúc nộp đơn đến khi ra quyết định"
                        />
                        <StatCard
                            label="Tuyển lâu nhất"
                            value={data.hiringTime.maxDays !== null ? `${formatNumber(data.hiringTime.maxDays, 1)} ngày` : "—"}
                            icon={Clock}
                            hint="Từ lúc nộp đơn đến khi ra quyết định"
                        />
                        <StatCard
                            label="Điểm bài làm trung bình"
                            value={data.avgScore !== null ? `${formatNumber(data.avgScore, 2)}/10` : "—"}
                            icon={Award01}
                            hint={`Trên tổng ${formatNumber(data.totalGraded)} bài đã chấm`}
                        />
                    </div>

                    {/* Phễu chuyển đổi & Phân bố điểm */}
                    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                        <div className="xl:col-span-6">
                            <FunnelCard
                                title="Phễu chuyển đổi qua từng vòng"
                                description="Số lượng ứng viên đạt từng mốc trong khoảng thời gian đã chọn."
                                steps={funnelSteps}
                                className="h-full"
                            />
                        </div>
                        <div className="xl:col-span-6">
                            <HistogramCard
                                title="Phân bố điểm bài làm"
                                description="Số lượng bài làm theo từng khoảng điểm trên thang 10."
                                data={histogramData}
                                countLabel="Số bài làm"
                                className="h-full"
                            />
                        </div>
                    </div>

                    {/* Bảng tỷ lệ chuyển đổi chi tiết */}
                    <section
                        aria-labelledby="conversion-rates-heading"
                        className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary"
                    >
                        <div className="flex flex-col gap-0.5">
                            <h2 id="conversion-rates-heading" className="text-md font-semibold text-primary">
                                Tỷ lệ qua từng vòng tuyển dụng
                            </h2>
                            <p className="text-sm text-tertiary">
                                Chi tiết tỷ lệ chuyển đổi giữa hai giai đoạn liên tiếp và tỷ lệ tuyển chọn cuối cùng.
                            </p>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                                <thead>
                                    <tr className="border-b border-secondary text-xs font-medium text-tertiary">
                                        <th scope="col" className="py-3 pr-4">Giai đoạn chuyển đổi</th>
                                        <th scope="col" className="px-3 py-3 text-right">Số lượng</th>
                                        <th scope="col" className="py-3 pl-3 text-right">Tỷ lệ (%)</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-secondary">
                                    {stageRows.map((row) => (
                                        <tr key={row.label} className="hover:bg-primary_hover">
                                            <td className="py-3 pr-4 font-medium text-primary">{row.label}</td>
                                            <td className="tabular px-3 py-3 text-right text-secondary">{row.detail}</td>
                                            <td className="tabular py-3 pl-3 text-right font-semibold text-primary">
                                                {formatNumber(row.rate, 1)}%
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </>
            )}
        </div>
    );
}
