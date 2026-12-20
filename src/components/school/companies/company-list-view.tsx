"use client";

import { Building07 } from "@untitledui/icons";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { DataTable, type DataRow, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, type FilterField } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { COMPANY_STATUS_LABEL } from "@/modules/common/labels";

export interface CompanyListItem {
    id: string;
    name: string;
    taxCode: string | null;
    industry: string;
    size: string;
    representative: string;
    status: string;
    verifiedAt: string | null;
    createdAt: string;
}

export interface CompanyListViewProps {
    items: CompanyListItem[];
    nextCursor: string | null;
}

const FILTER_FIELDS: FilterField[] = [
    {
        type: "search",
        name: "q",
        label: "Tìm doanh nghiệp",
        placeholder: "Tên doanh nghiệp hoặc mã số thuế...",
    },
    {
        type: "select",
        name: "status",
        label: "Trạng thái xác minh",
        options: [
            { label: "Chờ xác minh", value: "PENDING" },
            { label: "Đã xác minh", value: "VERIFIED" },
            { label: "Bị từ chối", value: "REJECTED" },
            { label: "Tạm khóa", value: "SUSPENDED" },
        ],
    },
];

const COLUMNS: DataTableColumn[] = [
    { key: "name", label: "Doanh nghiệp", type: "link", hrefKey: "href", sortable: true },
    { key: "taxCode", label: "Mã số thuế", type: "text", sortable: true },
    { key: "industry", label: "Ngành nghề", type: "text", sortable: true },
    { key: "representative", label: "Người đại diện", type: "text", sortable: true },
    {
        key: "status",
        label: "Trạng thái",
        type: "badge",
        sortable: true,
        badgeMap: COMPANY_STATUS_LABEL,
    },
    { key: "createdAt", label: "Ngày đăng ký", type: "date", sortable: true },
    { key: "verifiedAt", label: "Ngày xác minh", type: "date", sortable: true, hiddenByDefault: true },
];

export function CompanyListView({ items, nextCursor }: CompanyListViewProps) {
    const rows: DataRow[] = items.map((c) => ({
        id: c.id,
        name: c.name,
        href: `/school/companies/${c.id}`,
        taxCode: c.taxCode,
        industry: c.industry || null,
        representative: c.representative || null,
        status: c.status,
        createdAt: c.createdAt,
        verifiedAt: c.verifiedAt,
    }));

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Quản lý doanh nghiệp"
                description="Xem hồ sơ đăng ký, kiểm tra giấy phép kinh doanh, xác minh hoặc tạm khóa doanh nghiệp đối tác."
            />

            <FilterBar fields={FILTER_FIELDS} saveKey="school-companies" />

            <DataTable
                caption="Danh sách doanh nghiệp"
                columns={COLUMNS}
                rows={rows}
                rowId="id"
                storageKey="school-companies"
                emptyState={
                    <EmptyState
                        icon={Building07}
                        title="Không tìm thấy doanh nghiệp phù hợp"
                        description="Thử thay đổi từ khóa tìm kiếm hoặc trạng thái lọc để xem thêm doanh nghiệp."
                    />
                }
            />

            <CursorPagination nextCursor={nextCursor} shown={items.length} />
        </div>
    );
}
