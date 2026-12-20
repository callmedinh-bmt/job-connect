"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle, CheckVerified02, Clock, FileSearch02, XCircle } from "@untitledui/icons";
import { Table, TableCard } from "@/components/application/table/table";
import { Badge, BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, type FilterField } from "@/components/shared/filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { cx } from "@/utils/cx";

export interface PendingReviewRow {
    id: string;
    title: string;
    companyId: string;
    companyName: string;
    field: string;
    estimatedHours: number;
    version: number;
    submittedAt: string;
    waitHours: number;
}

export interface ReviewHistoryRow {
    id: string;
    challengeId: string;
    challengeTitle: string;
    challengeStatus: string;
    companyId: string;
    companyName: string;
    reviewerName: string;
    decision: "APPROVE" | "REQUEST_CHANGES" | "REJECT";
    reason: string;
    version: number;
    createdAt: string;
}

export interface ReviewQueueViewProps {
    tab: "pending" | "history";
    pendingCount: number;
    historyCount: number;
    maxEstimatedHours: number;
    pendingItems: PendingReviewRow[];
    historyItems: ReviewHistoryRow[];
    nextCursor: string | null;
}

const DECISION_META = {
    APPROVE: { label: "Đã duyệt", color: "success" as const, icon: CheckCircle },
    REQUEST_CHANGES: { label: "Yêu cầu sửa", color: "orange" as const, icon: AlertTriangle },
    REJECT: { label: "Từ chối", color: "error" as const, icon: XCircle },
};

function formatWaitDuration(waitHours: number): string {
    if (waitHours < 1) return "Dưới 1 giờ";
    if (waitHours < 24) return `${formatNumber(Math.round(waitHours))} giờ`;
    const days = Math.floor(waitHours / 24);
    const remHours = Math.round(waitHours % 24);
    return remHours > 0 ? `${formatNumber(days)} ngày ${remHours} giờ` : `${formatNumber(days)} ngày`;
}

function WaitBadge({ waitHours }: { waitHours: number }) {
    if (waitHours >= 48) {
        return (
            <BadgeWithIcon color="error" size="sm" iconLeading={AlertTriangle}>
                <span className="tabular">Chờ lâu · {formatWaitDuration(waitHours)}</span>
            </BadgeWithIcon>
        );
    }
    if (waitHours >= 24) {
        return (
            <BadgeWithIcon color="warning" size="sm" iconLeading={Clock}>
                <span className="tabular">Ưu tiên · {formatWaitDuration(waitHours)}</span>
            </BadgeWithIcon>
        );
    }
    return (
        <BadgeWithIcon color="gray" size="sm" iconLeading={Clock}>
            <span className="tabular">{formatWaitDuration(waitHours)}</span>
        </BadgeWithIcon>
    );
}

export function ReviewQueueView({
    tab,
    pendingCount,
    historyCount,
    maxEstimatedHours,
    pendingItems,
    historyItems,
    nextCursor,
}: ReviewQueueViewProps) {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();

    const switchTab = (nextTab: "pending" | "history") => {
        const qs = new URLSearchParams();
        if (nextTab === "history") qs.set("tab", "history");
        const q = searchParams.get("q");
        if (q) qs.set("q", q);
        router.push(qs.size > 0 ? `${pathname}?${qs}` : pathname);
    };

    const filterFields: FilterField[] =
        tab === "pending"
            ? [
                  {
                      type: "search",
                      name: "q",
                      label: "Tìm bài toán hoặc doanh nghiệp",
                      placeholder: "Nhập tiêu đề bài toán, tên doanh nghiệp...",
                  },
                  {
                      type: "select",
                      name: "wait",
                      label: "Thời gian chờ",
                      options: [
                          { label: "Chờ trên 24 giờ", value: "24h" },
                          { label: "Chờ trên 48 giờ (cần xử lý gấp)", value: "48h" },
                      ],
                  },
              ]
            : [
                  {
                      type: "search",
                      name: "q",
                      label: "Tìm bài toán hoặc doanh nghiệp",
                      placeholder: "Nhập tiêu đề bài toán, tên doanh nghiệp...",
                  },
                  {
                      type: "select",
                      name: "decision",
                      label: "Quyết định duyệt",
                      options: [
                          { label: "Đã duyệt", value: "APPROVE" },
                          { label: "Yêu cầu sửa", value: "REQUEST_CHANGES" },
                          { label: "Từ chối", value: "REJECT" },
                      ],
                  },
              ];

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Duyệt bài toán"
                description="Xem xét nội dung, tiêu chí chấm điểm, quyền lợi và điều khoản trước khi công bố bài toán đến sinh viên."
            />

            <div role="tablist" aria-label="Chế độ xem duyệt bài toán" className="flex flex-wrap items-center gap-2 border-b border-secondary pb-3">
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "pending"}
                    onClick={() => switchTab("pending")}
                    className={cx(
                        "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                        tab === "pending"
                            ? "bg-brand-primary_alt text-brand-secondary ring-1 ring-brand"
                            : "bg-secondary text-secondary hover:bg-secondary_hover",
                    )}
                >
                    <span>Hàng chờ duyệt</span>
                    <span className="tabular rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary ring-1 ring-secondary">
                        {formatNumber(pendingCount)}
                    </span>
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "history"}
                    onClick={() => switchTab("history")}
                    className={cx(
                        "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                        tab === "history"
                            ? "bg-brand-primary_alt text-brand-secondary ring-1 ring-brand"
                            : "bg-secondary text-secondary hover:bg-secondary_hover",
                    )}
                >
                    <span>Lịch sử đã duyệt</span>
                    <span className="tabular rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary ring-1 ring-secondary">
                        {formatNumber(historyCount)}
                    </span>
                </button>
            </div>

            <FilterBar fields={filterFields} saveKey={`school-reviews-${tab}`} />

            {tab === "pending" ? (
                pendingItems.length === 0 ? (
                    <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
                        <EmptyState
                            icon={CheckVerified02}
                            title="Không có bài toán nào đang chờ duyệt"
                            description="Tất cả bài toán phù hợp bộ lọc đã được xử lý. Bạn có thể chuyển sang tab lịch sử để tra cứu lại."
                            action={
                                <Button color="secondary" size="sm" onClick={() => switchTab("history")}>
                                    Xem lịch sử đã duyệt
                                </Button>
                            }
                        />
                    </div>
                ) : (
                    <TableCard.Root size="sm">
                        <div className="flex items-center justify-between border-b border-secondary px-4 py-3">
                            <p className="tabular text-sm text-tertiary">
                                Hiển thị {formatNumber(pendingItems.length)} bài toán chờ duyệt (xếp chờ lâu nhất lên đầu)
                            </p>
                        </div>

                        <div className="hidden md:block">
                            <Table aria-label="Hàng chờ duyệt bài toán">
                                <Table.Header>
                                    <Table.Head id="title" label="Bài toán" isRowHeader />
                                    <Table.Head id="company" label="Doanh nghiệp" />
                                    <Table.Head id="hours" label="Giờ ước tính" />
                                    <Table.Head id="wait" label="Thời gian chờ" />
                                    <Table.Head id="submitted" label="Gửi duyệt lúc" />
                                    <Table.Head id="actions" label="" />
                                </Table.Header>
                                <Table.Body items={pendingItems}>
                                    {(item) => {
                                        const exceedsHours = item.estimatedHours > maxEstimatedHours;
                                        return (
                                            <Table.Row id={item.id}>
                                                <Table.Cell>
                                                    <div className="flex flex-col gap-0.5">
                                                        <Link
                                                            href={`/school/reviews/${item.id}`}
                                                            className="font-semibold text-primary hover:text-brand-secondary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                                                        >
                                                            {item.title}
                                                        </Link>
                                                        <span className="text-xs text-tertiary">
                                                            {item.field} · Phiên bản {item.version}
                                                        </span>
                                                    </div>
                                                </Table.Cell>
                                                <Table.Cell>
                                                    <Link
                                                        href={`/school/companies/${item.companyId}`}
                                                        className="text-sm text-secondary hover:text-brand-secondary hover:underline"
                                                    >
                                                        {item.companyName}
                                                    </Link>
                                                </Table.Cell>
                                                <Table.Cell>
                                                    {exceedsHours ? (
                                                        <BadgeWithIcon color="error" size="sm" iconLeading={AlertTriangle}>
                                                            <span className="tabular">
                                                                {formatNumber(item.estimatedHours)}g (vượt {maxEstimatedHours}g)
                                                            </span>
                                                        </BadgeWithIcon>
                                                    ) : (
                                                        <span className="tabular text-sm text-secondary">
                                                            {formatNumber(item.estimatedHours)} giờ
                                                        </span>
                                                    )}
                                                </Table.Cell>
                                                <Table.Cell>
                                                    <WaitBadge waitHours={item.waitHours} />
                                                </Table.Cell>
                                                <Table.Cell>
                                                    <span className="tabular text-sm text-secondary">
                                                        {formatDateTime(item.submittedAt)}
                                                    </span>
                                                </Table.Cell>
                                                <Table.Cell className="text-right">
                                                    <Button href={`/school/reviews/${item.id}`} color="primary" size="sm">
                                                        Xem & duyệt
                                                    </Button>
                                                </Table.Cell>
                                            </Table.Row>
                                        );
                                    }}
                                </Table.Body>
                            </Table>
                        </div>

                        <ul aria-label="Hàng chờ duyệt bài toán" className="flex flex-col divide-y divide-secondary md:hidden">
                            {pendingItems.map((item) => {
                                const exceedsHours = item.estimatedHours > maxEstimatedHours;
                                return (
                                    <li key={item.id} className="flex flex-col gap-3 p-4">
                                        <div className="flex flex-col gap-1">
                                            <Link
                                                href={`/school/reviews/${item.id}`}
                                                className="text-md font-semibold text-primary hover:text-brand-secondary"
                                            >
                                                {item.title}
                                            </Link>
                                            <p className="text-sm text-tertiary">
                                                {item.companyName} · {item.field} · v{item.version}
                                            </p>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <WaitBadge waitHours={item.waitHours} />
                                            {exceedsHours ? (
                                                <BadgeWithIcon color="error" size="sm" iconLeading={AlertTriangle}>
                                                    <span className="tabular">{formatNumber(item.estimatedHours)}g (vượt chuẩn)</span>
                                                </BadgeWithIcon>
                                            ) : (
                                                <Badge color="gray" size="sm">
                                                    <span className="tabular">{formatNumber(item.estimatedHours)} giờ</span>
                                                </Badge>
                                            )}
                                        </div>
                                        <div className="flex items-center justify-between gap-2 pt-1">
                                            <span className="tabular text-xs text-tertiary">{formatDateTime(item.submittedAt)}</span>
                                            <Button href={`/school/reviews/${item.id}`} color="primary" size="sm">
                                                Xem & duyệt
                                            </Button>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </TableCard.Root>
                )
            ) : historyItems.length === 0 ? (
                <div className="rounded-xl bg-primary shadow-xs ring-1 ring-secondary">
                    <EmptyState
                        icon={FileSearch02}
                        title="Chưa có lịch sử duyệt phù hợp"
                        description="Chưa ghi nhận quyết định duyệt nào khớp điều kiện tìm kiếm."
                    />
                </div>
            ) : (
                <TableCard.Root size="sm">
                    <div className="flex items-center justify-between border-b border-secondary px-4 py-3">
                        <p className="tabular text-sm text-tertiary">
                            Hiển thị {formatNumber(historyItems.length)} lượt duyệt gần nhất
                        </p>
                    </div>

                    <div className="hidden md:block">
                        <Table aria-label="Lịch sử duyệt bài toán">
                            <Table.Header>
                                <Table.Head id="title" label="Bài toán" isRowHeader />
                                <Table.Head id="company" label="Doanh nghiệp" />
                                <Table.Head id="decision" label="Quyết định" />
                                <Table.Head id="status" label="Trạng thái hiện tại" />
                                <Table.Head id="reviewer" label="Người duyệt" />
                                <Table.Head id="time" label="Thời gian" />
                            </Table.Header>
                            <Table.Body items={historyItems}>
                                {(item) => {
                                    const meta = DECISION_META[item.decision];
                                    return (
                                        <Table.Row id={item.id}>
                                            <Table.Cell>
                                                <div className="flex flex-col gap-0.5">
                                                    <Link
                                                        href={`/school/reviews/${item.challengeId}`}
                                                        className="font-semibold text-primary hover:text-brand-secondary hover:underline"
                                                    >
                                                        {item.challengeTitle}
                                                    </Link>
                                                    <span className="line-clamp-1 text-xs text-tertiary">
                                                        v{item.version} · Lý do: {item.reason}
                                                    </span>
                                                </div>
                                            </Table.Cell>
                                            <Table.Cell>
                                                <Link
                                                    href={`/school/companies/${item.companyId}`}
                                                    className="text-sm text-secondary hover:text-brand-secondary hover:underline"
                                                >
                                                    {item.companyName}
                                                </Link>
                                            </Table.Cell>
                                            <Table.Cell>
                                                <BadgeWithIcon color={meta.color} size="sm" iconLeading={meta.icon}>
                                                    {meta.label}
                                                </BadgeWithIcon>
                                            </Table.Cell>
                                            <Table.Cell>
                                                <StatusBadge kind="challenge" status={item.challengeStatus} size="sm" />
                                            </Table.Cell>
                                            <Table.Cell>
                                                <span className="text-sm text-secondary">{item.reviewerName}</span>
                                            </Table.Cell>
                                            <Table.Cell>
                                                <span className="tabular text-sm text-secondary">
                                                    {formatDateTime(item.createdAt)}
                                                </span>
                                            </Table.Cell>
                                        </Table.Row>
                                    );
                                }}
                            </Table.Body>
                        </Table>
                    </div>

                    <ul aria-label="Lịch sử duyệt bài toán" className="flex flex-col divide-y divide-secondary md:hidden">
                        {historyItems.map((item) => {
                            const meta = DECISION_META[item.decision];
                            return (
                                <li key={item.id} className="flex flex-col gap-2 p-4">
                                    <Link
                                        href={`/school/reviews/${item.challengeId}`}
                                        className="text-md font-semibold text-primary hover:text-brand-secondary"
                                    >
                                        {item.challengeTitle}
                                    </Link>
                                    <p className="text-sm text-tertiary">
                                        {item.companyName} · v{item.version}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <BadgeWithIcon color={meta.color} size="sm" iconLeading={meta.icon}>
                                            {meta.label}
                                        </BadgeWithIcon>
                                        <StatusBadge kind="challenge" status={item.challengeStatus} size="sm" />
                                    </div>
                                    <p className="text-sm text-secondary">Lý do: {item.reason}</p>
                                    <p className="tabular text-xs text-tertiary">
                                        {item.reviewerName} · {formatDateTime(item.createdAt)}
                                    </p>
                                </li>
                            );
                        })}
                    </ul>
                </TableCard.Root>
            )}

            <CursorPagination
                nextCursor={nextCursor}
                shown={tab === "pending" ? pendingItems.length : historyItems.length}
            />
        </div>
    );
}
