"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download01, Columns03, ArrowRight } from "@untitledui/icons";
import type { Selection, SortDescriptor } from "react-aria-components";
import { Table, TableCard } from "@/components/application/table/table";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Dropdown } from "@/components/base/dropdown/dropdown";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import type { BadgeColor } from "@/modules/common/labels";
import { cx } from "@/utils/cx";

export type DataCell = string | number | boolean | null;
export type DataRow = Record<string, DataCell>;

export interface DataTableColumn {
    key: string;
    label: string;
    type: "text" | "number" | "date" | "badge" | "score" | "link";
    sortable?: boolean;
    hiddenByDefault?: boolean;
    /** Với type "badge": giá trị -> nhãn + màu. */
    badgeMap?: Record<string, { label: string; color: BadgeColor }>;
    /** Với type "link": khóa của cột chứa đường dẫn (không truyền hàm vì props phải serialize được). */
    hrefKey?: string;
}

export interface BulkAction {
    label: string;
    /** post: gửi { ids } tới endpoint; link: chuyển tới endpoint?ids=a,b. */
    action: "post" | "link";
    endpoint: string;
    /** Nội dung xác nhận; có thì hiện hộp thoại trước khi chạy. */
    confirm?: string;
}

export interface DataTableProps {
    /** Tên bảng, đọc cho trình đọc màn hình. */
    caption: string;
    columns: DataTableColumn[];
    rows: DataRow[];
    /** Khóa của cột chứa id duy nhất của dòng. */
    rowId: string;
    selectable?: boolean;
    bulkActions?: BulkAction[];
    /** POST tới đây để tạo job xuất Excel. */
    exportEndpoint?: string;
    emptyState: ReactNode;
    /** Khóa lưu cột hiển thị trong localStorage; mặc định theo caption. */
    storageKey?: string;
}

const EXPORT_POLL_MS = 2000;
const EXPORT_MAX_POLLS = 90;

function compareCells(a: DataCell, b: DataCell, type: DataTableColumn["type"]): number {
    // Giá trị rỗng luôn xếp cuối.
    if (a === null || a === "") return b === null || b === "" ? 0 : 1;
    if (b === null || b === "") return -1;
    if (type === "number" || type === "score") return Number(a) - Number(b);
    if (type === "date") return Date.parse(String(a)) - Date.parse(String(b));
    return String(a).localeCompare(String(b), "vi");
}

function renderCell(col: DataTableColumn, row: DataRow): ReactNode {
    const v = row[col.key] ?? null;
    switch (col.type) {
        case "number":
            return v === null ? "—" : <span className="tabular">{formatNumber(Number(v), Number.isInteger(Number(v)) ? 0 : 1)}</span>;
        case "score":
            return v === null ? "—" : <span className="tabular font-semibold text-primary">{formatNumber(Number(v), Number.isInteger(Number(v)) ? 0 : 1)}</span>;
        case "date":
            return <span className="tabular">{formatDateTime(v === null ? null : String(v))}</span>;
        case "badge": {
            const info = col.badgeMap?.[String(v)];
            return v === null ? "—" : <Badge color={info?.color ?? "gray"} size="sm">{info?.label ?? String(v)}</Badge>;
        }
        case "link": {
            const href = col.hrefKey ? row[col.hrefKey] : null;
            if (v === null) return "—";
            return typeof href === "string" ? (
                <Link href={href} className="rounded-sm font-semibold text-brand-secondary outline-brand hover:text-brand-secondary_hover hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">
                    {String(v)}
                </Link>
            ) : (
                String(v)
            );
        }
        default:
            return v === null || v === "" ? "—" : String(v);
    }
}

export function DataTable({ caption, columns, rows, rowId, selectable, bulkActions = [], exportEndpoint, emptyState, storageKey }: DataTableProps) {
    const router = useRouter();
    const toast = useToast();
    const storage = `jobconnect:table:${storageKey ?? caption}`;

    const defaultVisible = useMemo(() => columns.filter((c) => !c.hiddenByDefault).map((c) => c.key), [columns]);
    const [visibleKeys, setVisibleKeys] = useState<string[]>(defaultVisible);
    const [sort, setSort] = useState<SortDescriptor | undefined>();
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [pendingBulk, setPendingBulk] = useState<BulkAction | null>(null);
    const [exporting, setExporting] = useState(false);

    // Đọc lựa chọn cột sau khi mount để HTML server và client khớp nhau.
    useEffect(() => {
        try {
            const raw = window.localStorage.getItem(storage);
            if (!raw) return;
            const stored = JSON.parse(raw) as string[];
            const valid = stored.filter((k) => columns.some((c) => c.key === k));
            if (valid.length > 0) setVisibleKeys(valid);
        } catch {
            // Dữ liệu lưu hỏng thì dùng cột mặc định.
        }
    }, [storage, columns]);

    const visibleColumns = useMemo(() => columns.filter((c) => visibleKeys.includes(c.key)), [columns, visibleKeys]);

    const sortedRows = useMemo(() => {
        if (!sort?.column) return rows;
        const col = columns.find((c) => c.key === sort.column);
        if (!col) return rows;
        const dir = sort.direction === "descending" ? -1 : 1;
        return [...rows].sort((a, b) => dir * compareCells(a[col.key] ?? null, b[col.key] ?? null, col.type));
    }, [rows, columns, sort]);

    const ids = useMemo(() => rows.map((r) => String(r[rowId])), [rows, rowId]);
    // Bỏ các id không còn trong trang hiện tại (sau khi tải lại dữ liệu).
    const selectedIds = useMemo(() => ids.filter((id) => selected.has(id)), [ids, selected]);

    const onSelectionChange = (sel: Selection) => setSelected(sel === "all" ? new Set(ids) : new Set(Array.from(sel, String)));

    const toggleColumn = (sel: Selection) => {
        const next = sel === "all" ? columns.map((c) => c.key) : Array.from(sel, String);
        if (next.length === 0) return;
        setVisibleKeys(next);
        window.localStorage.setItem(storage, JSON.stringify(next));
    };

    const runBulk = useCallback(
        async (a: BulkAction) => {
            await apiFetch(a.endpoint, { method: "POST", body: { ids: selectedIds } });
            toast.success(`Đã thực hiện “${a.label}” cho ${selectedIds.length} dòng.`);
            setSelected(new Set());
            router.refresh();
        },
        [selectedIds, toast, router],
    );

    const onBulkClick = (a: BulkAction) => {
        if (a.confirm) setPendingBulk(a);
        else runBulk(a).catch((e) => toast.error(describeError(e)));
    };

    const exportExcel = async () => {
        if (!exportEndpoint || exporting) return;
        setExporting(true);
        try {
            const created = await apiFetch<{ id?: string; data?: { id: string } }>(exportEndpoint, { method: "POST", body: {} });
            const id = created.id ?? created.data?.id;
            if (!id) throw new Error("Máy chủ không trả về mã tệp xuất.");
            toast.info("Đang tạo tệp Excel. Việc này có thể mất vài giây.");
            for (let i = 0; i < EXPORT_MAX_POLLS; i++) {
                await new Promise((r) => setTimeout(r, EXPORT_POLL_MS));
                const job = await apiFetch<{ status?: string; downloadUrl?: string; url?: string; data?: { status?: string; downloadUrl?: string; url?: string } }>(`/api/v1/exports/${id}`);
                const j = job.data ?? job;
                if (j.status === "DONE") {
                    toast.success("Tệp Excel đã sẵn sàng, đang tải xuống.");
                    window.location.assign(j.downloadUrl ?? j.url ?? `/api/v1/exports/${id}/download`);
                    return;
                }
                if (j.status === "FAILED") throw new Error("Tạo tệp Excel thất bại. Vui lòng thử lại.");
            }
            throw new Error("Tạo tệp quá lâu. Hãy thử lại sau.");
        } catch (e) {
            toast.error(describeError(e));
        } finally {
            setExporting(false);
        }
    };

    const toolbar = (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-secondary px-4 py-3">
            <p className="tabular text-sm text-tertiary">{formatNumber(rows.length)} dòng</p>
            <div className="flex flex-wrap items-center gap-2">
                <Dropdown.Root>
                    <Button color="secondary" size="sm" iconLeading={Columns03}>
                        Cột hiển thị
                    </Button>
                    <Dropdown.Popover className="w-60">
                        <Dropdown.Menu aria-label="Chọn cột hiển thị" selectionMode="multiple" selectedKeys={new Set(visibleKeys)} onSelectionChange={toggleColumn}>
                            {columns.map((c) => (
                                <Dropdown.Item key={c.key} id={c.key} label={c.label} selectionIndicator="checkbox" />
                            ))}
                        </Dropdown.Menu>
                    </Dropdown.Popover>
                </Dropdown.Root>
                {exportEndpoint && (
                    <Button color="secondary" size="sm" iconLeading={Download01} isLoading={exporting} onClick={exportExcel}>
                        Xuất Excel
                    </Button>
                )}
            </div>
        </div>
    );

    const bulkBar = selectable && selectedIds.length > 0 && (
        <div role="region" aria-label="Hành động hàng loạt" className="flex flex-wrap items-center gap-3 border-b border-secondary bg-secondary px-4 py-3">
            <p aria-live="polite" className="tabular text-sm font-medium text-primary">Đã chọn {selectedIds.length} dòng</p>
            <div className="flex flex-wrap items-center gap-2">
                {bulkActions.map((a) =>
                    a.action === "link" ? (
                        <Button key={a.label} href={`${a.endpoint}?ids=${encodeURIComponent(selectedIds.join(","))}`} color="secondary" size="sm" iconTrailing={ArrowRight}>
                            {a.label}
                        </Button>
                    ) : (
                        <Button key={a.label} color="secondary" size="sm" onClick={() => onBulkClick(a)}>
                            {a.label}
                        </Button>
                    ),
                )}
                <Button color="tertiary" size="sm" onClick={() => setSelected(new Set())}>
                    Bỏ chọn
                </Button>
            </div>
        </div>
    );

    if (rows.length === 0) return <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">{emptyState}</div>;

    const firstKey = visibleColumns[0]?.key;

    return (
        <TableCard.Root size="sm">
            {toolbar}
            {bulkBar}

            {/* Desktop và tablet: bảng */}
            <div className="hidden md:block">
                <Table
                    aria-label={caption}
                    selectionMode={selectable ? "multiple" : "none"}
                    selectionBehavior={selectable ? "toggle" : undefined}
                    selectedKeys={selectable ? selected : undefined}
                    onSelectionChange={selectable ? onSelectionChange : undefined}
                    sortDescriptor={sort}
                    onSortChange={setSort}
                >
                    <Table.Header columns={visibleColumns}>
                        {(col) => (
                            <Table.Head id={col.key} label={col.label} isRowHeader={col.key === firstKey} allowsSorting={col.sortable} />
                        )}
                    </Table.Header>
                    <Table.Body items={sortedRows.map((r) => ({ ...r, id: String(r[rowId]) }))}>
                        {(row) => (
                            <Table.Row id={row.id} columns={visibleColumns}>
                                {(col) => <Table.Cell className={cx(col.type === "number" || col.type === "score" ? "text-right" : "")}>{renderCell(col, row)}</Table.Cell>}
                            </Table.Row>
                        )}
                    </Table.Body>
                </Table>
            </div>

            {/* Mobile: danh sách thẻ */}
            <ul aria-label={caption} className="flex flex-col divide-y divide-secondary md:hidden">
                {sortedRows.map((row) => {
                    const id = String(row[rowId]);
                    const [head, ...rest] = visibleColumns;
                    return (
                        <li key={id} className="flex flex-col gap-3 p-4">
                            <div className="flex items-start gap-3">
                                {selectable && (
                                    <Checkbox
                                        aria-label={`Chọn dòng ${row[head?.key ?? rowId] ?? id}`}
                                        isSelected={selected.has(id)}
                                        onChange={(on: boolean) => setSelected((cur) => { const n = new Set(cur); if (on) n.add(id); else n.delete(id); return n; })}
                                    />
                                )}
                                <div className="min-w-0 text-md font-semibold text-primary">{head && renderCell(head, row)}</div>
                            </div>
                            <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                                {rest.map((c) => (
                                    <div key={c.key} className="flex min-w-0 flex-col">
                                        <dt className="text-xs text-quaternary">{c.label}</dt>
                                        <dd className="text-sm text-secondary">{renderCell(c, row)}</dd>
                                    </div>
                                ))}
                            </dl>
                        </li>
                    );
                })}
            </ul>

            {pendingBulk && (
                <ConfirmDialog
                    isOpen
                    onOpenChange={(open) => !open && setPendingBulk(null)}
                    title={pendingBulk.label}
                    description={`${pendingBulk.confirm} (áp dụng cho ${selectedIds.length} dòng đã chọn)`}
                    confirmLabel={pendingBulk.label}
                    onConfirm={() => runBulk(pendingBulk)}
                />
            )}
        </TableCard.Root>
    );
}
