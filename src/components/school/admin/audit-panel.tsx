"use client";

import Link from "next/link";
import { ClipboardCheck, XClose } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { FilterBar } from "@/components/shared/filter-bar";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { ROLE_LABEL } from "@/modules/common/labels";
import { SimpleTable, type SimpleColumn } from "@/components/school/monitoring/simple-table";

export interface AuditRow {
    id: string;
    actorId: string | null;
    actorName: string | null;
    actorEmail: string | null;
    actorRole: "STUDENT" | "COMPANY" | "SCHOOL" | null;
    action: string;
    entityType: string;
    entityId: string;
    /** JSON đã chuyển thành chuỗi để truyền từ server sang client. */
    before: string | null;
    after: string | null;
    requestId: string | null;
    createdAt: string;
}

export interface AuditPanelProps {
    rows: AuditRow[];
    nextCursor: string | null;
    actorId?: string;
    exportParams: Record<string, unknown>;
}

function Changes({ row }: { row: AuditRow }) {
    if (!row.before && !row.after) return <span className="text-tertiary">—</span>;
    return (
        <details className="group">
            <summary className="cursor-pointer rounded-sm text-sm font-semibold text-brand-secondary outline-brand focus-visible:outline-2 focus-visible:outline-offset-2">Xem thay đổi</summary>
            <div className="mt-2 flex max-w-md flex-col gap-2">
                {row.before && (
                    <div>
                        <p className="text-xs font-medium text-tertiary">Trước</p>
                        <pre className="max-h-40 overflow-auto rounded-md bg-secondary p-2 text-xs break-words whitespace-pre-wrap text-secondary">{row.before}</pre>
                    </div>
                )}
                {row.after && (
                    <div>
                        <p className="text-xs font-medium text-tertiary">Sau</p>
                        <pre className="max-h-40 overflow-auto rounded-md bg-secondary p-2 text-xs break-words whitespace-pre-wrap text-secondary">{row.after}</pre>
                    </div>
                )}
                {row.requestId && <p className="tabular text-xs text-quaternary">Mã yêu cầu: {row.requestId}</p>}
            </div>
        </details>
    );
}

const COLUMNS: SimpleColumn<AuditRow>[] = [
    { id: "time", label: "Thời gian", cell: (r) => <span className="tabular">{formatDateTime(r.createdAt)}</span> },
    {
        id: "actor",
        label: "Người thực hiện",
        cell: (r) =>
            r.actorId ? (
                <div className="flex min-w-0 flex-col gap-0.5">
                    <Link href={`/school/admin?tab=audit&actorId=${r.actorId}`} className="rounded-sm font-semibold text-brand-secondary outline-brand hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">
                        {r.actorName ?? "Không rõ"}
                    </Link>
                    <span className="text-xs text-tertiary">{r.actorRole ? ROLE_LABEL[r.actorRole] : r.actorEmail}</span>
                </div>
            ) : (
                <span className="text-tertiary">Hệ thống</span>
            ),
    },
    { id: "action", label: "Hành động", cell: (r) => <code className="font-mono text-xs text-primary">{r.action}</code> },
    {
        id: "entity",
        label: "Đối tượng",
        cell: (r) => (
            <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm text-primary">{r.entityType}</span>
                <span className="tabular max-w-48 truncate text-xs text-tertiary" title={r.entityId}>{r.entityId}</span>
            </div>
        ),
    },
    { id: "changes", label: "Chi tiết", cell: (r) => <Changes row={r} /> },
];

export function AuditPanel({ rows, nextCursor, actorId, exportParams }: AuditPanelProps) {
    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-2xl text-sm text-tertiary">Nhật ký chỉ đọc, mới nhất ở trên. Bấm tên người thực hiện để xem mọi thao tác của người đó.</p>
                <ExportButton kind="audit" params={exportParams} label="Xuất nhật ký" />
            </div>
            <FilterBar
                fields={[
                    { type: "search", name: "action", label: "Hành động", placeholder: "Ví dụ: setting.update" },
                    { type: "search", name: "entityType", label: "Loại đối tượng", placeholder: "Ví dụ: appeal" },
                    { type: "date-range", name: "created", label: "Khoảng ngày" },
                ]}
            />
            {actorId && (
                <p className="flex flex-wrap items-center gap-3 text-sm text-secondary">
                    Đang lọc theo một người thực hiện.
                    <Button href="/school/admin?tab=audit" color="tertiary" size="sm" iconLeading={XClose}>Bỏ lọc người thực hiện</Button>
                </p>
            )}
            <SimpleTable
                caption="Nhật ký thao tác"
                columns={COLUMNS}
                rows={rows}
                summary={`Hiển thị ${formatNumber(rows.length)} dòng`}
                empty={<EmptyState icon={ClipboardCheck} title="Không có thao tác nào" description="Không có dòng nhật ký khớp bộ lọc. Hãy mở rộng khoảng ngày hoặc bỏ bớt điều kiện." />}
            />
            {rows.length > 0 && <CursorPagination nextCursor={nextCursor} shown={rows.length} />}
        </div>
    );
}
