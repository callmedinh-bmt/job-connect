"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    Columns03,
    Copy01,
    Edit03,
    Eye,
    Plus,
    Send01,
    SlashCircle01,
} from "@untitledui/icons";
import type { Selection, SortDescriptor } from "react-aria-components";
import { Table, TableCard } from "@/components/application/table/table";
import { Button } from "@/components/base/buttons/button";
import { Dropdown } from "@/components/base/dropdown/dropdown";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDate, formatNumber, timeLeft } from "@/lib/datetime";
import { WORK_MODE_LABEL } from "@/modules/common/labels";
import { CancelChallengeDialog } from "./cancel-challenge-dialog";
import {
    CANCELLABLE_STATUSES,
    EDITABLE_STATUSES,
    getNextDeadlineInfo,
    type CompanyChallengeRow,
} from "./types";

interface ColumnDef {
    key: string;
    label: string;
    sortable?: boolean;
    hiddenByDefault?: boolean;
}

const COLUMNS: ColumnDef[] = [
    { key: "title", label: "Tên bài toán", sortable: true },
    { key: "status", label: "Trạng thái", sortable: true },
    { key: "applicationsCount", label: "Số đơn", sortable: true },
    { key: "slots", label: "Suất / Vị trí", sortable: true },
    { key: "deadline", label: "Hạn kế tiếp", sortable: true },
    { key: "pendingGradingCount", label: "Chờ chấm", sortable: true },
    { key: "createdAt", label: "Ngày tạo", sortable: true, hiddenByDefault: true },
    { key: "actions", label: "Thao tác" },
];

const STORAGE_KEY = "jobconnect:table:company-challenges";

export interface CompanyChallengesTableProps {
    rows: CompanyChallengeRow[];
    canWrite: boolean;
    hasActiveFilter: boolean;
}

export function CompanyChallengesTable({ rows, canWrite, hasActiveFilter }: CompanyChallengesTableProps) {
    const router = useRouter();
    const toast = useToast();

    const defaultVisible = useMemo(
        () => COLUMNS.filter((c) => !c.hiddenByDefault).map((c) => c.key),
        [],
    );
    const [overrideKeys, setOverrideKeys] = useState<string[] | null>(null);
    const storedRaw = useSyncExternalStore(
        useCallback((onStoreChange: () => void) => {
            window.addEventListener("storage", onStoreChange);
            return () => window.removeEventListener("storage", onStoreChange);
        }, []),
        () => window.localStorage.getItem(STORAGE_KEY),
        () => null,
    );
    const visibleKeys = useMemo(() => {
        if (overrideKeys) return overrideKeys;
        if (!storedRaw) return defaultVisible;
        try {
            const parsed = JSON.parse(storedRaw) as string[];
            const valid = parsed.filter((k) => COLUMNS.some((c) => c.key === k));
            return valid.length > 0 ? valid : defaultVisible;
        } catch {
            return defaultVisible;
        }
    }, [overrideKeys, storedRaw, defaultVisible]);
    const [sort, setSort] = useState<SortDescriptor | undefined>();
    const [busyId, setBusyId] = useState<string | null>(null);
    const [submitTarget, setSubmitTarget] = useState<CompanyChallengeRow | null>(null);
    const [cancelTarget, setCancelTarget] = useState<CompanyChallengeRow | null>(null);

    const visibleColumns = useMemo(
        () => COLUMNS.filter((c) => visibleKeys.includes(c.key)),
        [visibleKeys],
    );

    const toggleColumns = (sel: Selection) => {
        const next = sel === "all" ? COLUMNS.map((c) => c.key) : Array.from(sel, String);
        if (next.length === 0) return;
        setOverrideKeys(next);
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    };

    const sortedRows = useMemo(() => {
        if (!sort?.column) return rows;
        const dir = sort.direction === "descending" ? -1 : 1;
        return [...rows].sort((a, b) => {
            switch (sort.column) {
                case "title":
                    return dir * a.title.localeCompare(b.title, "vi");
                case "status":
                    return dir * a.status.localeCompare(b.status);
                case "applicationsCount":
                    return dir * (a.applicationsCount - b.applicationsCount);
                case "slots":
                    return dir * (a.candidateSlots - b.candidateSlots);
                case "pendingGradingCount":
                    return dir * (a.pendingGradingCount - b.pendingGradingCount);
                case "deadline": {
                    const da = getNextDeadlineInfo(a).at;
                    const db = getNextDeadlineInfo(b).at;
                    if (!da) return db ? 1 : 0;
                    if (!db) return -1;
                    return dir * (Date.parse(da) - Date.parse(db));
                }
                case "createdAt":
                    return dir * (Date.parse(a.createdAt) - Date.parse(b.createdAt));
                default:
                    return 0;
            }
        });
    }, [rows, sort]);

    const handleClone = async (row: CompanyChallengeRow) => {
        if (busyId) return;
        setBusyId(row.id);
        try {
            const res = await apiFetch<{ id?: string; data?: { id: string } }>(
                `/api/v1/challenges/${row.id}/clone`,
                { method: "POST" },
            );
            const newId = res.id ?? res.data?.id;
            toast.success("Đã nhân bản bài toán thành bản nháp mới.");
            if (newId) {
                router.push(`/company/challenges/${newId}/edit`);
            } else {
                router.refresh();
            }
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setBusyId(null);
        }
    };

    const handleSubmitReview = async (row: CompanyChallengeRow) => {
        await apiFetch(`/api/v1/challenges/${row.id}/submit-review`, { method: "POST" });
        toast.success("Đã gửi bài toán sang nhà trường chờ duyệt.");
        router.refresh();
    };

    const renderActions = (row: CompanyChallengeRow) => {
        const canEdit = canWrite && EDITABLE_STATUSES.has(row.status);
        const canCancel = canWrite && CANCELLABLE_STATUSES.has(row.status);
        const isBusy = busyId === row.id;

        return (
            <div className="flex flex-wrap items-center justify-end gap-1.5">
                <Button href={`/company/challenges/${row.id}`} color="tertiary" size="sm" iconLeading={Eye}>
                    Quản lý
                </Button>
                {canEdit && (
                    <Button href={`/company/challenges/${row.id}/edit`} color="secondary" size="sm" iconLeading={Edit03}>
                        Sửa
                    </Button>
                )}
                {canWrite && (
                    <Dropdown.Root>
                        <Button color="tertiary" size="sm" isLoading={isBusy}>
                            Thêm
                        </Button>
                        <Dropdown.Popover className="w-52">
                            <Dropdown.Menu aria-label={`Thao tác nhanh cho ${row.title}`}>
                                {canEdit && (
                                    <Dropdown.Item
                                        id="submit-review"
                                        icon={Send01}
                                        label="Gửi nhà trường duyệt"
                                        onAction={() => setSubmitTarget(row)}
                                    />
                                )}
                                <Dropdown.Item
                                    id="clone"
                                    icon={Copy01}
                                    label="Nhân bản thành nháp mới"
                                    onAction={() => handleClone(row)}
                                />
                                {canCancel && (
                                    <Dropdown.Item
                                        id="cancel"
                                        icon={SlashCircle01}
                                        label="Hủy bài toán"
                                        onAction={() => setCancelTarget(row)}
                                    />
                                )}
                            </Dropdown.Menu>
                        </Dropdown.Popover>
                    </Dropdown.Root>
                )}
            </div>
        );
    };

    if (rows.length === 0) {
        return (
            <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
                <EmptyState
                    title={hasActiveFilter ? "Không tìm thấy bài toán phù hợp" : "Chưa có bài toán nào"}
                    description={
                        hasActiveFilter
                            ? "Thử xóa bớt điều kiện lọc hoặc đổi từ khóa tìm kiếm."
                            : "Tạo bài toán tuyển dụng đầu tiên để tiếp nhận đơn ứng tuyển và đánh giá sinh viên thực tế."
                    }
                    action={
                        hasActiveFilter ? (
                            <Button href="/company/challenges" color="secondary" size="md">
                                Xóa bộ lọc
                            </Button>
                        ) : canWrite ? (
                            <Button href="/company/challenges/new" color="primary" size="md" iconLeading={Plus}>
                                Tạo bài toán mới
                            </Button>
                        ) : undefined
                    }
                />
            </div>
        );
    }

    return (
        <>
            <TableCard.Root size="sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-secondary px-4 py-3">
                    <p className="tabular text-sm text-tertiary">
                        Hiển thị {formatNumber(rows.length)} bài toán
                    </p>
                    <Dropdown.Root>
                        <Button color="secondary" size="sm" iconLeading={Columns03}>
                            Cột hiển thị
                        </Button>
                        <Dropdown.Popover className="w-60">
                            <Dropdown.Menu
                                aria-label="Chọn cột hiển thị"
                                selectionMode="multiple"
                                selectedKeys={new Set(visibleKeys)}
                                onSelectionChange={toggleColumns}
                            >
                                {COLUMNS.map((c) => (
                                    <Dropdown.Item key={c.key} id={c.key} label={c.label} selectionIndicator="checkbox" />
                                ))}
                            </Dropdown.Menu>
                        </Dropdown.Popover>
                    </Dropdown.Root>
                </div>

                {/* Desktop / tablet table */}
                <div className="hidden md:block">
                    <Table aria-label="Danh sách bài toán của doanh nghiệp" sortDescriptor={sort} onSortChange={setSort}>
                        <Table.Header columns={visibleColumns}>
                            {(col) => (
                                <Table.Head
                                    id={col.key}
                                    label={col.label}
                                    isRowHeader={col.key === "title"}
                                    allowsSorting={col.sortable}
                                />
                            )}
                        </Table.Header>
                        <Table.Body items={sortedRows}>
                            {(row) => {
                                const nextDeadline = getNextDeadlineInfo(row);
                                return (
                                    <Table.Row id={row.id} columns={visibleColumns}>
                                        {(col) => {
                                            switch (col.key) {
                                                case "title":
                                                    return (
                                                        <Table.Cell>
                                                            <div className="flex min-w-0 flex-col">
                                                                <Link
                                                                    href={`/company/challenges/${row.id}`}
                                                                    className="truncate font-semibold text-brand-secondary hover:text-brand-secondary_hover hover:underline"
                                                                >
                                                                    {row.title}
                                                                </Link>
                                                                <span className="truncate text-xs text-tertiary">
                                                                    {row.field} · {WORK_MODE_LABEL[row.workMode]} · {row.estimatedHours} giờ
                                                                </span>
                                                            </div>
                                                        </Table.Cell>
                                                    );
                                                case "status":
                                                    return (
                                                        <Table.Cell>
                                                            <StatusBadge kind="challenge" status={row.status} size="sm" />
                                                        </Table.Cell>
                                                    );
                                                case "applicationsCount":
                                                    return (
                                                        <Table.Cell className="tabular text-right font-medium text-primary">
                                                            {formatNumber(row.applicationsCount)}
                                                        </Table.Cell>
                                                    );
                                                case "slots":
                                                    return (
                                                        <Table.Cell className="tabular whitespace-nowrap text-secondary">
                                                            <span className="font-medium text-primary">{formatNumber(row.shortlistedCount)}</span>
                                                            /{formatNumber(row.candidateSlots)} suất · {formatNumber(row.positions)} vị trí
                                                        </Table.Cell>
                                                    );
                                                case "deadline":
                                                    return (
                                                        <Table.Cell className="tabular whitespace-nowrap">
                                                            {nextDeadline.at ? (
                                                                <div className="flex flex-col">
                                                                    <span className="text-sm text-primary">{formatDate(nextDeadline.at)}</span>
                                                                    <span className="text-xs text-tertiary">
                                                                        {nextDeadline.label} ({timeLeft(nextDeadline.at)})
                                                                    </span>
                                                                </div>
                                                            ) : (
                                                                <span className="text-tertiary">Chưa đặt lịch</span>
                                                            )}
                                                        </Table.Cell>
                                                    );
                                                case "pendingGradingCount":
                                                    return (
                                                        <Table.Cell className="tabular text-right">
                                                            {row.pendingGradingCount > 0 ? (
                                                                <Link
                                                                    href={`/company/challenges/${row.id}/grading`}
                                                                    className="font-semibold text-brand-secondary hover:underline"
                                                                >
                                                                    {formatNumber(row.pendingGradingCount)} bài
                                                                </Link>
                                                            ) : (
                                                                <span className="text-tertiary">0</span>
                                                            )}
                                                        </Table.Cell>
                                                    );
                                                case "createdAt":
                                                    return (
                                                        <Table.Cell className="tabular whitespace-nowrap text-tertiary">
                                                            {formatDate(row.createdAt)}
                                                        </Table.Cell>
                                                    );
                                                case "actions":
                                                    return <Table.Cell>{renderActions(row)}</Table.Cell>;
                                                default:
                                                    return <Table.Cell>—</Table.Cell>;
                                            }
                                        }}
                                    </Table.Row>
                                );
                            }}
                        </Table.Body>
                    </Table>
                </div>

                {/* Mobile card list */}
                <ul aria-label="Danh sách bài toán của doanh nghiệp" className="flex flex-col divide-y divide-secondary md:hidden">
                    {sortedRows.map((row) => {
                        const nextDeadline = getNextDeadlineInfo(row);
                        return (
                            <li key={row.id} className="flex flex-col gap-3 p-4">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <Link
                                            href={`/company/challenges/${row.id}`}
                                            className="font-semibold text-brand-secondary hover:underline"
                                        >
                                            {row.title}
                                        </Link>
                                        <p className="mt-0.5 text-xs text-tertiary">
                                            {row.field} · {WORK_MODE_LABEL[row.workMode]}
                                        </p>
                                    </div>
                                    <StatusBadge kind="challenge" status={row.status} size="sm" />
                                </div>

                                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                                    <div>
                                        <dt className="text-xs text-quaternary">Số đơn</dt>
                                        <dd className="tabular font-medium text-primary">{formatNumber(row.applicationsCount)}</dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-quaternary">Suất / Vị trí</dt>
                                        <dd className="tabular text-secondary">
                                            {row.shortlistedCount}/{row.candidateSlots} suất · {row.positions} vị trí
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-quaternary">{nextDeadline.label}</dt>
                                        <dd className="tabular text-secondary">
                                            {nextDeadline.at ? `${formatDate(nextDeadline.at)} (${timeLeft(nextDeadline.at)})` : "Chưa đặt lịch"}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-quaternary">Chờ chấm</dt>
                                        <dd className="tabular font-medium text-primary">{formatNumber(row.pendingGradingCount)} bài</dd>
                                    </div>
                                </dl>

                                <div className="border-t border-secondary pt-2">{renderActions(row)}</div>
                            </li>
                        );
                    })}
                </ul>
            </TableCard.Root>

            {submitTarget && (
                <ConfirmDialog
                    isOpen
                    onOpenChange={(open) => !open && setSubmitTarget(null)}
                    title="Gửi bài toán để nhà trường duyệt"
                    description={
                        <>
                            Bài toán <span className="font-medium text-primary">“{submitTarget.title}”</span> sẽ được kiểm tra đủ điều kiện (đề bài, sản phẩm nộp, 3–8 tiêu chí tổng 100%, kỹ năng bắt buộc, 4 mốc thời gian) và chuyển sang trạng thái Chờ duyệt.
                        </>
                    }
                    confirmLabel="Gửi duyệt"
                    onConfirm={() => handleSubmitReview(submitTarget)}
                />
            )}

            {cancelTarget && (
                <CancelChallengeDialog
                    challengeId={cancelTarget.id}
                    challengeTitle={cancelTarget.title}
                    isOpen
                    onOpenChange={(open) => !open && setCancelTarget(null)}
                />
            )}
        </>
    );
}
