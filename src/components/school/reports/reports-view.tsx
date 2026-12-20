"use client";

import { BarChart01 } from "@untitledui/icons";
import { BarChartCard, HistogramCard } from "@/components/shared/charts";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { FilterBar, type FilterField } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { formatNumber } from "@/lib/datetime";

export interface TermOption {
    value: string;
    label: string;
}

interface Option {
    id: string;
    name: string;
}

interface SchoolReportData {
    overview: {
        challengesCount: number;
        applicationsCount: number;
        participatingStudents: number;
        selectedCount: number;
        selectionRate: number;
        avgScore: number | null;
    };
    byFaculty: { facultyId: string; facultyName: string; participatingStudents: number; applicationsCount: number; selectedCount: number; avgScore: number | null }[];
    byMajor: { majorId: string; majorName: string; participatingStudents: number; applicationsCount: number; selectedCount: number; avgScore: number | null }[];
    byCompany: { companyId: string; companyName: string; challengesCount: number; applicationsCount: number; selectedCount: number; avgScore: number | null }[];
    scoreDistribution: { range: string; count: number }[];
}

export interface ReportsViewProps {
    report: SchoolReportData;
    terms: TermOption[];
    faculties: Option[];
    majors: Option[];
    companies: Option[];
    exportParams: Record<string, unknown>;
}

const GROUP_COLUMNS = (nameLabel: string, extra: DataTableColumn): DataTableColumn[] => [
    { key: "name", label: nameLabel, type: "text", sortable: true },
    extra,
    { key: "applications", label: "Đơn ứng tuyển", type: "number", sortable: true },
    { key: "selected", label: "Được chọn", type: "number", sortable: true },
    { key: "avgScore", label: "Điểm trung bình", type: "score", sortable: true },
];

function Block({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold text-primary">{title}</h2>
            {children}
        </section>
    );
}

export function ReportsView({ report, terms, faculties, majors, companies, exportParams }: ReportsViewProps) {
    const filters: FilterField[] = [
        { type: "select", name: "term", label: "Học kỳ", options: terms },
        { type: "select", name: "facultyId", label: "Khoa", options: faculties.map((f) => ({ label: f.name, value: f.id })) },
        { type: "select", name: "majorId", label: "Ngành", options: majors.map((m) => ({ label: m.name, value: m.id })) },
        { type: "select", name: "companyId", label: "Doanh nghiệp", options: companies.map((c) => ({ label: c.name, value: c.id })) },
    ];

    const { overview } = report;
    const empty = <EmptyState icon={BarChart01} title="Chưa có dữ liệu" description="Không có đơn ứng tuyển nào khớp bộ lọc. Hãy chọn học kỳ khác hoặc bỏ bớt bộ lọc." />;

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Báo cáo"
                description="Số liệu ứng tuyển và kết quả theo học kỳ, khoa, ngành và doanh nghiệp. Tệp Excel xuất theo học kỳ đã chọn, không áp dụng lọc khoa, ngành, doanh nghiệp."
                actions={<ExportButton kind="report-term" params={exportParams} label="Xuất báo cáo Excel" />}
            />

            <FilterBar fields={filters} saveKey="school-reports" />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Bài toán" value={overview.challengesCount} />
                <StatCard label="Đơn ứng tuyển" value={overview.applicationsCount} />
                <StatCard label="Sinh viên tham gia" value={overview.participatingStudents} />
                <StatCard
                    label="Điểm trung bình"
                    value={overview.avgScore === null ? "—" : `${formatNumber(overview.avgScore, 2)} / 10`}
                    hint={`Được chọn ${formatNumber(overview.selectedCount)} đơn (${formatNumber(overview.selectionRate, 1)}% đơn đã có quyết định)`}
                />
            </div>

            {overview.applicationsCount === 0 ? (
                <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">{empty}</div>
            ) : (
                <>
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                        <HistogramCard
                            title="Phân bố điểm"
                            description="Số bài có điểm tổng trong từng khoảng, thang 10."
                            data={report.scoreDistribution.map((b) => ({ bucket: b.range, count: b.count }))}
                            countLabel="Số bài"
                        />
                        <BarChartCard
                            title="Ứng tuyển và được chọn theo khoa"
                            data={report.byFaculty.map((f) => ({ name: f.facultyName, applications: f.applicationsCount, selected: f.selectedCount }))}
                            xKey="name"
                            xLabel="Khoa"
                            series={[
                                { key: "applications", label: "Đơn ứng tuyển" },
                                { key: "selected", label: "Được chọn" },
                            ]}
                        />
                    </div>

                    <Block title="Theo khoa">
                        <DataTable
                            caption="Báo cáo theo khoa"
                            rowId="id"
                            columns={GROUP_COLUMNS("Khoa", { key: "students", label: "Sinh viên tham gia", type: "number", sortable: true })}
                            rows={report.byFaculty.map((f) => ({ id: f.facultyId, name: f.facultyName, students: f.participatingStudents, applications: f.applicationsCount, selected: f.selectedCount, avgScore: f.avgScore }))}
                            emptyState={empty}
                        />
                    </Block>
                    <Block title="Theo ngành">
                        <DataTable
                            caption="Báo cáo theo ngành"
                            rowId="id"
                            columns={GROUP_COLUMNS("Ngành", { key: "students", label: "Sinh viên tham gia", type: "number", sortable: true })}
                            rows={report.byMajor.map((m) => ({ id: m.majorId, name: m.majorName, students: m.participatingStudents, applications: m.applicationsCount, selected: m.selectedCount, avgScore: m.avgScore }))}
                            emptyState={empty}
                        />
                    </Block>
                    <Block title="Theo doanh nghiệp">
                        <DataTable
                            caption="Báo cáo theo doanh nghiệp"
                            rowId="id"
                            columns={GROUP_COLUMNS("Doanh nghiệp", { key: "challenges", label: "Bài toán", type: "number", sortable: true })}
                            rows={report.byCompany.map((c) => ({ id: c.companyId, name: c.companyName, challenges: c.challengesCount, applications: c.applicationsCount, selected: c.selectedCount, avgScore: c.avgScore }))}
                            emptyState={empty}
                        />
                    </Block>
                </>
            )}
        </div>
    );
}
