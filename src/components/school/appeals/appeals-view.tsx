"use client";

import Link from "next/link";
import { ArrowRight, RefreshCcw01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, type FilterField } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { APPEAL_STATUS_LABEL } from "@/modules/common/labels";
import { SimpleTable, type SimpleColumn } from "@/components/school/monitoring/simple-table";

export interface AppealRow {
    id: string;
    challengeId: string;
    challengeTitle: string;
    companyName: string;
    studentName: string;
    studentCode: string | null;
    status: string;
    hasReply: boolean;
    createdAt: string;
}

const FILTERS: FilterField[] = [
    {
        type: "select",
        name: "status",
        label: "Trạng thái",
        options: Object.entries(APPEAL_STATUS_LABEL).map(([value, info]) => ({ value, label: info.label })),
    },
];

const COLUMNS: SimpleColumn<AppealRow>[] = [
    {
        id: "student",
        label: "Sinh viên",
        cell: (r) => (
            <div className="flex min-w-0 flex-col gap-0.5">
                <span className="font-semibold text-primary">{r.studentName}</span>
                <span className="tabular text-xs font-normal text-tertiary">{r.studentCode ?? "Chưa có MSSV"}</span>
            </div>
        ),
    },
    {
        id: "challenge",
        label: "Bài toán",
        cell: (r) => (
            <div className="flex min-w-0 flex-col gap-0.5">
                <Link href={`/school/reviews/${r.challengeId}`} className="font-semibold text-primary hover:text-brand-secondary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">{r.challengeTitle}</Link>
                <span className="text-xs text-tertiary">{r.companyName}</span>
            </div>
        ),
    },
    { id: "status", label: "Trạng thái", cell: (r) => <StatusBadge kind="appeal" status={r.status} size="sm" /> },
    { id: "createdAt", label: "Ngày gửi", cell: (r) => <span className="tabular">{formatDateTime(r.createdAt)}</span> },
    {
        id: "actions",
        label: "Thao tác",
        alignRight: true,
        cell: (r) => (
            <Button href={`/school/appeals/${r.id}`} color={r.status === "OPEN" || r.status === "COMPANY_REPLIED" ? "primary" : "secondary"} size="sm" iconTrailing={ArrowRight}>
                {r.status === "OPEN" || r.status === "COMPANY_REPLIED" ? "Xử lý" : "Xem"}
            </Button>
        ),
    },
];

export function AppealsView({ items, nextCursor }: { items: AppealRow[]; nextCursor: string | null }) {
    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Phúc tra kết quả"
                description="Xem yêu cầu phúc tra của sinh viên, đối chiếu điểm chấm và phản hồi của doanh nghiệp rồi đưa ra quyết định cuối cùng."
            />
            <FilterBar fields={FILTERS} saveKey="school-appeals" />
            <SimpleTable
                caption="Yêu cầu phúc tra"
                columns={COLUMNS}
                rows={items}
                summary={`Hiển thị ${formatNumber(items.length)} yêu cầu`}
                empty={<EmptyState icon={RefreshCcw01} title="Không có yêu cầu phúc tra" description="Khi sinh viên gửi phúc tra sau lúc công bố kết quả, yêu cầu sẽ hiện ở đây. Thử bỏ bộ lọc nếu bạn đang lọc." />}
            />
            {items.length > 0 && <CursorPagination nextCursor={nextCursor} shown={items.length} />}
        </div>
    );
}
