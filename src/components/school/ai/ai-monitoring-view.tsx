"use client";

import { Stars02 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { BarChartCard, HistogramCard } from "@/components/shared/charts";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, type FilterField } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { FIT_COMPONENT_LABEL } from "@/modules/common/labels";
import type { MatchWeightsInput } from "@/modules/school/dto";
import { SimpleTable, type SimpleColumn } from "@/components/school/monitoring/simple-table";
import { AiFeedbackList, type AiFeedbackRow } from "./ai-feedback-list";
import { AiToggle } from "./ai-toggle";
import { AiWeightsForm } from "./ai-weights-form";

export type { AiFeedbackRow };

export interface AiVersionRow {
    id: string;
    version: number;
    weights: MatchWeightsInput;
    reason: string;
    createdByName: string | null;
    createdAt: string;
}

interface BucketCounts {
    "0-20": number;
    "20-40": number;
    "40-60": number;
    "60-80": number;
    "80-100": number;
}

interface Distribution {
    byFaculty: { facultyId: string | null; facultyName: string; count: number; avgFitScore: number; buckets: BucketCounts }[];
    byMajor: { majorId: string | null; majorName: string; facultyName: string; count: number; avgFitScore: number; buckets: BucketCounts }[];
    selectionRatesByBand: { band: string; totalApplications: number; selectedCount: number; selectionRate: number }[];
}

export interface AiMonitoringViewProps {
    enabled: boolean;
    currentVersion: number;
    currentWeights: MatchWeightsInput;
    distribution: Distribution;
    feedback: AiFeedbackRow[];
    feedbackNextCursor: string | null;
    versions: AiVersionRow[];
    faculties: { id: string; name: string }[];
    majors: { id: string; name: string }[];
}

const BANDS = ["0-20", "20-40", "40-60", "60-80", "80-100"] as const;
const MAX_MAJORS_IN_CHART = 12;

function Block({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
    return (
        <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
                <h2 className="text-lg font-semibold text-primary">{title}</h2>
                {description && <p className="max-w-3xl text-sm text-tertiary">{description}</p>}
            </div>
            {children}
        </section>
    );
}

const weightText = (w: MatchWeightsInput) =>
    (["required", "content", "preferred", "conditions"] as const).map((k) => `${FIT_COMPONENT_LABEL[k]} ${w[k]}`).join(" · ");

export function AiMonitoringView({ enabled, currentVersion, currentWeights, distribution, feedback, feedbackNextCursor, versions, faculties, majors }: AiMonitoringViewProps) {
    const filters: FilterField[] = [
        { type: "select", name: "facultyId", label: "Khoa", options: faculties.map((f) => ({ label: f.name, value: f.id })) },
        { type: "select", name: "majorId", label: "Ngành", options: majors.map((m) => ({ label: m.name, value: m.id })) },
        {
            type: "select",
            name: "feedbackStatus",
            label: "Phản hồi điểm",
            options: [
                { label: "Chưa xem", value: "OPEN" },
                { label: "Đã xem", value: "REVIEWED" },
            ],
        },
    ];

    const totalScored = distribution.byFaculty.reduce((a, f) => a + f.count, 0);
    const avgScore = totalScored > 0 ? distribution.byFaculty.reduce((a, f) => a + f.avgFitScore * f.count, 0) / totalScored : null;
    const histogram = BANDS.map((b) => ({ bucket: b, count: distribution.byFaculty.reduce((a, f) => a + f.buckets[b], 0) }));
    const majorsTop = [...distribution.byMajor].sort((a, b) => b.count - a.count).slice(0, MAX_MAJORS_IN_CHART);

    const versionColumns: SimpleColumn<AiVersionRow>[] = [
        {
            id: "version",
            label: "Phiên bản",
            cell: (r) => (
                <span className="flex flex-wrap items-center gap-2">
                    <span className="tabular font-semibold text-primary">Phiên bản {r.version}</span>
                    {r.version === currentVersion && <Badge color="brand" size="sm">Đang dùng</Badge>}
                </span>
            ),
        },
        { id: "weights", label: "Trọng số (%)", cell: (r) => <span className="tabular">{weightText(r.weights)}</span> },
        { id: "reason", label: "Lý do", cell: (r) => r.reason },
        { id: "by", label: "Người tạo", cell: (r) => r.createdByName ?? "Hệ thống" },
        { id: "at", label: "Ngày tạo", cell: (r) => <span className="tabular">{formatDateTime(r.createdAt)}</span> },
    ];

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Giám sát AI"
                description="Theo dõi điểm AI gợi ý có công bằng giữa các khoa, ngành không; xem phản hồi “điểm chưa đúng” và điều chỉnh trọng số khi cần."
                actions={<AiToggle enabled={enabled} />}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <StatCard label="Lượt tính điểm AI" value={totalScored} hint="Theo bộ lọc khoa, ngành đang chọn" icon={Stars02} />
                <StatCard label="Điểm phù hợp trung bình" value={avgScore === null ? "—" : formatNumber(avgScore, 1)} hint="Thang 0 đến 100" />
                <StatCard label="Phiên bản thuật toán" value={`Phiên bản ${currentVersion}`} hint={weightText(currentWeights)} />
            </div>

            <FilterBar fields={filters} />

            <Block title="Phân bố điểm" description="Lấy từ điểm AI đã lưu lúc ứng tuyển. Khoa hoặc ngành nào lệch hẳn so với phần còn lại là dấu hiệu cần xem lại thuật toán.">
                {totalScored === 0 ? (
                    <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
                        <EmptyState icon={Stars02} title="Chưa có điểm AI để thống kê" description="Biểu đồ sẽ xuất hiện khi sinh viên ứng tuyển và hệ thống đã tính điểm. Thử bỏ bộ lọc nếu bạn đang lọc." />
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                        <HistogramCard title="Số lượt theo khoảng điểm" data={histogram} countLabel="Số lượt" />
                        <BarChartCard
                            title="Tỷ lệ được chọn theo khoảng điểm"
                            description="Phần trăm đơn được doanh nghiệp chọn trong từng khoảng điểm AI."
                            data={distribution.selectionRatesByBand.map((b) => ({ band: b.band, rate: Math.round(b.selectionRate * 1000) / 10 }))}
                            xKey="band"
                            xLabel="Khoảng điểm"
                            series={[{ key: "rate", label: "Tỷ lệ được chọn (%)" }]}
                        />
                        <BarChartCard
                            title="Điểm trung bình theo khoa"
                            data={distribution.byFaculty.map((f) => ({ name: f.facultyName, avg: Math.round(f.avgFitScore * 10) / 10 }))}
                            xKey="name"
                            xLabel="Khoa"
                            layout="vertical"
                            series={[{ key: "avg", label: "Điểm trung bình" }]}
                        />
                        <BarChartCard
                            title="Điểm trung bình theo ngành"
                            description={distribution.byMajor.length > MAX_MAJORS_IN_CHART ? `${MAX_MAJORS_IN_CHART} ngành có nhiều lượt nhất.` : undefined}
                            data={majorsTop.map((m) => ({ name: m.majorName, avg: Math.round(m.avgFitScore * 10) / 10 }))}
                            xKey="name"
                            xLabel="Ngành"
                            layout="vertical"
                            series={[{ key: "avg", label: "Điểm trung bình" }]}
                        />
                    </div>
                )}
            </Block>

            <Block title="Phản hồi “điểm chưa đúng”" description="Sinh viên và doanh nghiệp báo điểm AI chưa phản ánh đúng. Xem, ghi chú rồi đánh dấu đã xem.">
                {feedback.length === 0 ? (
                    <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
                        <EmptyState icon={Stars02} title="Chưa có phản hồi nào" description="Phản hồi sẽ hiện ở đây khi có người bấm “Báo điểm chưa đúng” trên điểm AI." />
                    </div>
                ) : (
                    <>
                        <AiFeedbackList items={feedback} />
                        <CursorPagination nextCursor={feedbackNextCursor} shown={feedback.length} />
                    </>
                )}
            </Block>

            <Block title="Phiên bản thuật toán" description="Mỗi lần đổi trọng số tạo một phiên bản mới; điểm của các phiên bản trước giữ nguyên.">
                <SimpleTable
                    caption="Các phiên bản thuật toán"
                    columns={versionColumns}
                    rows={versions}
                    empty={<EmptyState icon={Stars02} title="Chưa có phiên bản nào" description="Phiên bản đầu tiên được tạo khi bạn lưu trọng số ở bên dưới." />}
                />
            </Block>

            <Block title="Chỉnh trọng số">
                <AiWeightsForm current={currentWeights} currentVersion={currentVersion} />
            </Block>
        </div>
    );
}
