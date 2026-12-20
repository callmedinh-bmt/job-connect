"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { HistogramCard } from "@/components/shared/charts";
import { formatNumber } from "@/lib/datetime";
import type { ApplicantsDistributionData } from "./types";

export interface ApplicantsDistributionProps {
    distribution: ApplicantsDistributionData;
    aiEnabled: boolean;
}

export function ApplicantsDistribution({ distribution, aiEnabled }: ApplicantsDistributionProps) {
    const [metric, setMetric] = useState<"fit" | "potential">("fit");
    const [collapsed, setCollapsed] = useState(false);

    if (!aiEnabled) {
        return (
            <div className="rounded-xl border border-secondary bg-primary px-4 py-3 text-sm text-tertiary">
                Tính năng gợi ý điểm AI hiện đang tắt theo cấu hình của nhà trường. Biểu đồ phân bố điểm AI tạm ẩn.
            </div>
        );
    }

    const bins = metric === "fit" ? distribution.fitBins : distribution.potentialBins;
    const chartData = bins.map((b) => ({ bucket: b.range, count: b.count }));
    const hasAnyScore = bins.some((b) => b.count > 0);

    return (
        <section aria-labelledby="ai-dist-heading" className="flex flex-col gap-3 rounded-xl bg-primary p-4 ring-1 ring-secondary">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                    <h2 id="ai-dist-heading" className="text-sm font-semibold text-primary">
                        Phân bố điểm AI của toàn bộ ứng viên
                    </h2>
                    <Badge color="brand" size="sm">AI gợi ý</Badge>
                    <span className="tabular text-xs text-tertiary">
                        {formatNumber(distribution.totalApplicants)} đơn
                        {distribution.avgFitScore !== null ? ` · TB phù hợp: ${formatNumber(distribution.avgFitScore, 1)}%` : ""}
                        {distribution.avgPotentialScore !== null ? ` · TB tiềm năng: ${formatNumber(distribution.avgPotentialScore, 1)}` : ""}
                        {distribution.pendingCount > 0 ? ` · Đang tính: ${formatNumber(distribution.pendingCount)}` : ""}
                        {distribution.hiddenByStudentCount > 0 ? ` · Ẩn điểm AI: ${formatNumber(distribution.hiddenByStudentCount)}` : ""}
                    </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {!collapsed && (
                        <div role="group" aria-label="Chọn chỉ số biểu đồ" className="inline-flex rounded-lg border border-secondary bg-secondary/50 p-0.5">
                            <button
                                type="button"
                                onClick={() => setMetric("fit")}
                                aria-pressed={metric === "fit"}
                                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                                    metric === "fit" ? "bg-primary text-primary shadow-xs" : "text-tertiary hover:text-primary"
                                }`}
                            >
                                % phù hợp
                            </button>
                            <button
                                type="button"
                                onClick={() => setMetric("potential")}
                                aria-pressed={metric === "potential"}
                                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                                    metric === "potential" ? "bg-primary text-primary shadow-xs" : "text-tertiary hover:text-primary"
                                }`}
                            >
                                Điểm tiềm năng
                            </button>
                        </div>
                    )}
                    <Button
                        type="button"
                        color="tertiary"
                        size="sm"
                        iconTrailing={collapsed ? ChevronDown : ChevronUp}
                        onClick={() => setCollapsed((v) => !v)}
                    >
                        {collapsed ? "Hiện biểu đồ" : "Thu gọn"}
                    </Button>
                </div>
            </div>

            {!collapsed && (
                hasAnyScore ? (
                    <HistogramCard
                        title={metric === "fit" ? "Phân bố % phù hợp (AI gợi ý)" : "Phân bố điểm tiềm năng (AI gợi ý)"}
                        description="Số lượng ứng viên theo từng khoảng điểm 0–100 (chỉ tính ứng viên bật hiển thị điểm AI)."
                        data={chartData}
                        countLabel="Ứng viên"
                        height={190}
                        className="border-0 p-0 shadow-none ring-0"
                    />
                ) : (
                    <p className="py-6 text-center text-sm text-tertiary">
                        Chưa có ứng viên nào hoàn tất tính điểm AI để hiển thị phân bố.
                    </p>
                )
            )}
        </section>
    );
}
