"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
    ArrowRight,
    Award01,
    Columns03,
    File06,
    LayoutGrid01,
    PlayCircle,
    SearchLg,
    Table as TableIcon,
    XClose,
} from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import type { ApplicationStatus, ChallengeStatus } from "@/modules/common/enums";
import { APPLICATION_STATUS_LABEL } from "@/modules/common/labels";
import { CountdownBadge } from "./countdown-badge";

export interface StudentApplicationItem {
    id: string;
    challengeId: string;
    status: ApplicationStatus;
    appliedAt: string;
    shortlistedAt: string | null;
    submittedAt: string | null;
    decidedAt: string | null;
    statusReason: string | null;
    fitScore: number | null;
    challenge: {
        id: string;
        title: string;
        status: ChallengeStatus;
        applyDeadline: string | null;
        submitDeadline: string | null;
        company: {
            id: string;
            name: string;
            logoUrl: string | null;
        };
    };
    result: {
        total: number | null;
        rank: number | null;
        publishedAt: string;
    } | null;
}

export interface StudentApplicationsViewProps {
    items: StudentApplicationItem[];
    serverNowIso: string;
    aiEnabled: boolean;
    initialView: "table" | "kanban";
    initialStatus: string;
    initialQuery: string;
}

const KANBAN_COLUMNS: {
    key: string;
    title: string;
    statuses: ApplicationStatus[];
}[] = [
    { key: "applied", title: "Đã ứng tuyển", statuses: ["APPLIED"] },
    { key: "shortlisted", title: "Vào vòng làm bài", statuses: ["SHORTLISTED"] },
    { key: "submitted", title: "Đã nộp & chấm", statuses: ["SUBMITTED", "GRADED"] },
    { key: "interview", title: "Phỏng vấn", statuses: ["INTERVIEW"] },
    { key: "final", title: "Kết quả cuối", statuses: ["SELECTED", "NOT_SELECTED", "REJECTED", "FORFEITED", "WITHDRAWN"] },
];

const STATUS_OPTIONS = Object.entries(APPLICATION_STATUS_LABEL).map(([value, info]) => ({
    value,
    label: info.label,
}));

function canWithdraw(status: ApplicationStatus): boolean {
    return status === "APPLIED" || status === "SHORTLISTED";
}

function canEnterWorkspace(item: StudentApplicationItem): boolean {
    return item.status === "SHORTLISTED" || item.status === "SUBMITTED";
}

export function StudentApplicationsView({
    items,
    serverNowIso,
    aiEnabled,
    initialView,
    initialStatus,
    initialQuery,
}: StudentApplicationsViewProps) {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const toast = useToast();

    const [viewMode, setViewMode] = useState<"table" | "kanban">(initialView);
    const [statusFilter, setStatusFilter] = useState<string>(initialStatus);
    const [searchText, setSearchText] = useState<string>(initialQuery);
    const [withdrawTarget, setWithdrawTarget] = useState<StudentApplicationItem | null>(null);

    const syncUrl = (next: { view?: "table" | "kanban"; status?: string; q?: string }) => {
        const qs = new URLSearchParams(searchParams.toString());
        const v = next.view ?? viewMode;
        const s = next.status ?? statusFilter;
        const q = next.q ?? searchText;
        if (v === "kanban") qs.set("view", "kanban");
        else qs.delete("view");
        if (s) qs.set("status", s);
        else qs.delete("status");
        if (q.trim()) qs.set("q", q.trim());
        else qs.delete("q");
        const queryStr = qs.toString();
        router.replace(queryStr ? `${pathname}?${queryStr}` : pathname, { scroll: false });
    };

    const filtered = useMemo(() => {
        const q = searchText.trim().toLowerCase();
        return items.filter((item) => {
            if (statusFilter && item.status !== statusFilter) return false;
            if (q) {
                const hay = `${item.challenge.title} ${item.challenge.company.name}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [items, statusFilter, searchText]);

    const handleWithdraw = async () => {
        if (!withdrawTarget) return;
        try {
            await apiFetch(`/api/v1/applications/${withdrawTarget.id}/withdraw`, { method: "POST" });
            toast.success(`Đã rút đơn bài toán "${withdrawTarget.challenge.title}".`);
            setWithdrawTarget(null);
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
            throw err;
        }
    };

    const hasActiveFilter = Boolean(statusFilter || searchText.trim());

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Đơn ứng tuyển của tôi"
                description="Theo dõi tiến độ từng đơn, vào không gian làm bài khi qua vòng hồ sơ hoặc rút đơn trước khi nộp."
                actions={
                    <div className="flex items-center gap-2">
                        <div
                            role="group"
                            aria-label="Chế độ hiển thị"
                            className="inline-flex rounded-lg bg-secondary p-1 ring-1 ring-secondary"
                        >
                            <Button
                                color={viewMode === "table" ? "primary" : "tertiary"}
                                size="sm"
                                iconLeading={TableIcon}
                                onClick={() => {
                                    setViewMode("table");
                                    syncUrl({ view: "table" });
                                }}
                            >
                                Bảng
                            </Button>
                            <Button
                                color={viewMode === "kanban" ? "primary" : "tertiary"}
                                size="sm"
                                iconLeading={Columns03}
                                onClick={() => {
                                    setViewMode("kanban");
                                    syncUrl({ view: "kanban" });
                                }}
                            >
                                Kanban
                            </Button>
                        </div>
                        <Button href="/student/challenges" color="secondary" size="sm" iconTrailing={ArrowRight}>
                            Tìm bài toán mới
                        </Button>
                    </div>
                }
            />

            <div className="flex flex-col gap-3 rounded-xl bg-primary p-4 ring-1 ring-secondary sm:flex-row sm:items-end">
                <div className="flex-1">
                    <Input
                        label="Tìm kiếm"
                        placeholder="Tên bài toán hoặc doanh nghiệp"
                        icon={SearchLg}
                        value={searchText}
                        onChange={(val) => {
                            setSearchText(val);
                            syncUrl({ q: val });
                        }}
                    />
                </div>
                <div className="w-full sm:w-60">
                    <NativeSelect
                        label="Trạng thái đơn"
                        value={statusFilter}
                        onChange={(e) => {
                            const val = e.target.value;
                            setStatusFilter(val);
                            syncUrl({ status: val });
                        }}
                        options={[{ label: "Tất cả trạng thái", value: "" }, ...STATUS_OPTIONS]}
                    />
                </div>
                {hasActiveFilter && (
                    <Button
                        color="tertiary"
                        size="md"
                        iconLeading={XClose}
                        onClick={() => {
                            setStatusFilter("");
                            setSearchText("");
                            syncUrl({ status: "", q: "" });
                        }}
                    >
                        Xóa lọc
                    </Button>
                )}
            </div>

            {items.length === 0 ? (
                <div className="rounded-xl bg-primary ring-1 ring-secondary">
                    <EmptyState
                        icon={File06}
                        title="Bạn chưa ứng tuyển bài toán nào"
                        description="Khám phá danh sách bài toán đang mở từ doanh nghiệp và gửi đơn ứng tuyển phù hợp với kỹ năng của bạn."
                        action={
                            <Button href="/student/challenges" size="md" iconTrailing={ArrowRight}>
                                Khám phá bài toán
                            </Button>
                        }
                    />
                </div>
            ) : filtered.length === 0 ? (
                <div className="rounded-xl bg-primary ring-1 ring-secondary">
                    <EmptyState
                        icon={LayoutGrid01}
                        title="Không có đơn nào khớp bộ lọc"
                        description="Thử chọn trạng thái khác hoặc xóa từ khóa tìm kiếm để xem toàn bộ đơn."
                        action={
                            <Button
                                color="secondary"
                                size="sm"
                                onClick={() => {
                                    setStatusFilter("");
                                    setSearchText("");
                                    syncUrl({ status: "", q: "" });
                                }}
                            >
                                Xóa bộ lọc
                            </Button>
                        }
                    />
                </div>
            ) : viewMode === "table" ? (
                <div className="overflow-hidden rounded-xl bg-primary ring-1 ring-secondary">
                    <div className="border-b border-secondary px-4 py-3">
                        <p className="tabular text-sm text-tertiary">
                            Hiển thị {formatNumber(filtered.length)} / {formatNumber(items.length)} đơn
                        </p>
                    </div>

                    {/* Desktop table */}
                    <div className="hidden overflow-x-auto md:block">
                        <table className="w-full border-collapse text-left">
                            <thead className="border-b border-secondary bg-secondary text-xs font-medium text-tertiary">
                                <tr>
                                    <th scope="col" className="px-4 py-3">Bài toán / Doanh nghiệp</th>
                                    <th scope="col" className="px-4 py-3">Trạng thái</th>
                                    {aiEnabled && <th scope="col" className="px-4 py-3">Phù hợp (AI gợi ý)</th>}
                                    <th scope="col" className="px-4 py-3">Hạn nộp</th>
                                    <th scope="col" className="px-4 py-3">Ngày ứng tuyển</th>
                                    <th scope="col" className="px-4 py-3 text-right">Thao tác</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-secondary text-sm">
                                {filtered.map((item) => (
                                    <tr key={item.id} className="transition-colors hover:bg-secondary/50">
                                        <td className="px-4 py-3.5">
                                            <div className="flex flex-col gap-0.5">
                                                <Link
                                                    href={`/student/applications/${item.id}`}
                                                    className="font-semibold text-brand-secondary outline-brand hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                                                >
                                                    {item.challenge.title}
                                                </Link>
                                                <span className="text-xs text-tertiary">{item.challenge.company.name}</span>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <StatusBadge kind="application" status={item.status} size="sm" />
                                        </td>
                                        {aiEnabled && (
                                            <td className="px-4 py-3.5">
                                                {item.fitScore !== null ? (
                                                    <Badge color="brand" size="sm" className="tabular">
                                                        {formatNumber(item.fitScore)}%
                                                    </Badge>
                                                ) : (
                                                    <span className="text-xs text-tertiary">Chưa có</span>
                                                )}
                                            </td>
                                        )}
                                        <td className="px-4 py-3.5">
                                            {item.status === "SHORTLISTED" || item.status === "SUBMITTED" ? (
                                                <CountdownBadge
                                                    deadlineIso={item.challenge.submitDeadline}
                                                    serverNowIso={serverNowIso}
                                                />
                                            ) : item.challenge.submitDeadline ? (
                                                <span className="tabular text-xs text-tertiary">
                                                    {formatDateTime(item.challenge.submitDeadline)}
                                                </span>
                                            ) : (
                                                <span className="text-xs text-tertiary">—</span>
                                            )}
                                        </td>
                                        <td className="tabular px-4 py-3.5 text-tertiary">{formatDateTime(item.appliedAt)}</td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex items-center justify-end gap-2">
                                                {canEnterWorkspace(item) && (
                                                    <Button
                                                        href={`/student/workspace/${item.id}`}
                                                        color="primary"
                                                        size="sm"
                                                        iconLeading={PlayCircle}
                                                    >
                                                        {item.status === "SHORTLISTED" ? "Vào làm bài" : "Bài làm"}
                                                    </Button>
                                                )}
                                                {item.result && (
                                                    <Button
                                                        href={`/student/results/${item.id}`}
                                                        color="secondary"
                                                        size="sm"
                                                        iconLeading={Award01}
                                                    >
                                                        Kết quả
                                                    </Button>
                                                )}
                                                {canWithdraw(item.status) && (
                                                    <Button
                                                        color="secondary-destructive"
                                                        size="sm"
                                                        onClick={() => setWithdrawTarget(item)}
                                                    >
                                                        Rút đơn
                                                    </Button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* Mobile list */}
                    <ul className="divide-y divide-secondary md:hidden">
                        {filtered.map((item) => (
                            <li key={item.id} className="flex flex-col gap-3 p-4">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <Link
                                            href={`/student/applications/${item.id}`}
                                            className="font-semibold text-brand-secondary hover:underline"
                                        >
                                            {item.challenge.title}
                                        </Link>
                                        <p className="text-xs text-tertiary">{item.challenge.company.name}</p>
                                    </div>
                                    <StatusBadge kind="application" status={item.status} size="sm" />
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-xs text-tertiary">
                                    {aiEnabled && item.fitScore !== null && (
                                        <Badge color="brand" size="sm" className="tabular">
                                            Phù hợp {formatNumber(item.fitScore)}% (AI gợi ý)
                                        </Badge>
                                    )}
                                    {(item.status === "SHORTLISTED" || item.status === "SUBMITTED") && (
                                        <CountdownBadge
                                            deadlineIso={item.challenge.submitDeadline}
                                            serverNowIso={serverNowIso}
                                            prefix="Hạn nộp"
                                        />
                                    )}
                                    <span className="tabular">Ứng tuyển: {formatDateTime(item.appliedAt)}</span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {canEnterWorkspace(item) && (
                                        <Button
                                            href={`/student/workspace/${item.id}`}
                                            color="primary"
                                            size="sm"
                                            iconLeading={PlayCircle}
                                        >
                                            {item.status === "SHORTLISTED" ? "Vào làm bài" : "Bài làm"}
                                        </Button>
                                    )}
                                    {item.result && (
                                        <Button
                                            href={`/student/results/${item.id}`}
                                            color="secondary"
                                            size="sm"
                                            iconLeading={Award01}
                                        >
                                            Kết quả
                                        </Button>
                                    )}
                                    {canWithdraw(item.status) && (
                                        <Button
                                            color="secondary-destructive"
                                            size="sm"
                                            onClick={() => setWithdrawTarget(item)}
                                        >
                                            Rút đơn
                                        </Button>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 xl:grid-cols-5">
                    {KANBAN_COLUMNS.map((col) => {
                        const colItems = filtered.filter((item) => col.statuses.includes(item.status));
                        return (
                            <section
                                key={col.key}
                                aria-label={col.title}
                                className="flex flex-col gap-3 rounded-xl bg-secondary p-3 ring-1 ring-secondary"
                            >
                                <header className="flex items-center justify-between px-1">
                                    <h2 className="text-sm font-semibold text-primary">{col.title}</h2>
                                    <Badge color="gray" size="sm" className="tabular">
                                        {colItems.length}
                                    </Badge>
                                </header>
                                {colItems.length === 0 ? (
                                    <p className="rounded-lg bg-primary/60 px-3 py-6 text-center text-xs text-tertiary">
                                        Không có đơn
                                    </p>
                                ) : (
                                    <ul className="flex flex-col gap-2.5">
                                        {colItems.map((item) => (
                                            <li
                                                key={item.id}
                                                className="flex flex-col gap-2.5 rounded-lg bg-primary p-3 ring-1 ring-secondary"
                                            >
                                                <div className="flex flex-col gap-1">
                                                    <Link
                                                        href={`/student/applications/${item.id}`}
                                                        className="line-clamp-2 text-sm font-semibold text-brand-secondary hover:underline"
                                                    >
                                                        {item.challenge.title}
                                                    </Link>
                                                    <p className="truncate text-xs text-tertiary">
                                                        {item.challenge.company.name}
                                                    </p>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <StatusBadge kind="application" status={item.status} size="sm" />
                                                    {aiEnabled && item.fitScore !== null && (
                                                        <Badge color="brand" size="sm" className="tabular">
                                                            {formatNumber(item.fitScore)}%
                                                        </Badge>
                                                    )}
                                                </div>

                                                {(item.status === "SHORTLISTED" || item.status === "SUBMITTED") && (
                                                    <CountdownBadge
                                                        deadlineIso={item.challenge.submitDeadline}
                                                        serverNowIso={serverNowIso}
                                                    />
                                                )}

                                                <div className="flex flex-wrap items-center gap-1.5 border-t border-secondary pt-2">
                                                    {canEnterWorkspace(item) && (
                                                        <Button
                                                            href={`/student/workspace/${item.id}`}
                                                            color="primary"
                                                            size="sm"
                                                            iconLeading={PlayCircle}
                                                        >
                                                            {item.status === "SHORTLISTED" ? "Làm bài" : "Bài làm"}
                                                        </Button>
                                                    )}
                                                    {item.result && (
                                                        <Button
                                                            href={`/student/results/${item.id}`}
                                                            color="secondary"
                                                            size="sm"
                                                            iconLeading={Award01}
                                                        >
                                                            Kết quả
                                                        </Button>
                                                    )}
                                                    {canWithdraw(item.status) && (
                                                        <Button
                                                            color="tertiary"
                                                            size="sm"
                                                            onClick={() => setWithdrawTarget(item)}
                                                        >
                                                            Rút đơn
                                                        </Button>
                                                    )}
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        );
                    })}
                </div>
            )}

            <ConfirmDialog
                isOpen={Boolean(withdrawTarget)}
                onOpenChange={(open) => !open && setWithdrawTarget(null)}
                title="Xác nhận rút đơn ứng tuyển"
                description={
                    withdrawTarget ? (
                        <p>
                            Bạn sắp rút đơn khỏi bài toán <strong>{withdrawTarget.challenge.title}</strong>. Hành động
                            này không thể hoàn tác và suất làm bài (nếu đã được chọn) sẽ được trả lại ngay cho doanh
                            nghiệp.
                        </p>
                    ) : null
                }
                confirmLabel="Rút đơn"
                destructive
                onConfirm={handleWithdraw}
            />
        </div>
    );
}
