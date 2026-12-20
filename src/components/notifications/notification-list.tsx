"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    AlertCircle,
    Award01,
    Bell01,
    Calendar,
    Check,
    CheckDone01,
    ChevronDown,
    FileCheck02,
    Mail01,
} from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import { cx } from "@/utils/cx";

export interface SerializedNotification {
    id: string;
    type: string;
    title: string;
    body: string;
    link: string | null;
    readAt: string | null;
    createdAt: string;
}

export interface NotificationListProps {
    initialItems: SerializedNotification[];
    initialNextCursor: string | null;
    initialUnreadCount: number;
    initialUnreadOnly?: boolean;
    /** Đường dẫn gốc theo vai trò (ví dụ "/student", "/company", "/school"). */
    basePath?: string;
}

interface NotificationsResponse {
    items: SerializedNotification[];
    nextCursor: string | null;
    unreadCount: number;
}

function getTypeMeta(type: string) {
    switch (type) {
        case "INTERVIEW":
            return { icon: Calendar, label: "Phỏng vấn" };
        case "APPEAL":
            return { icon: AlertCircle, label: "Phúc tra" };
        case "RESULT_PUBLISHED":
            return { icon: Award01, label: "Kết quả" };
        case "SUBMISSION_RECEIVED":
            return { icon: FileCheck02, label: "Bài nộp" };
        case "APPLICATION_STATUS":
        case "APPLICATION_RECEIVED":
            return { icon: Mail01, label: "Đơn ứng tuyển" };
        default:
            return { icon: Bell01, label: "Thông báo" };
    }
}

function resolveNotificationHref(link: string | null, basePath?: string): string | null {
    if (!link) return null;
    if (link.startsWith("/")) return link;
    if (basePath) return `${basePath.replace(/\/$/, "")}/${link.replace(/^\//, "")}`;
    return null;
}

export function NotificationList({
    initialItems,
    initialNextCursor,
    initialUnreadCount,
    initialUnreadOnly = false,
    basePath,
}: NotificationListProps) {
    const router = useRouter();
    const toast = useToast();

    const [items, setItems] = useState<SerializedNotification[]>(initialItems);
    const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
    const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
    const [unreadOnly, setUnreadOnly] = useState<boolean>(initialUnreadOnly);
    const [isFiltering, setIsFiltering] = useState(false);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [markingId, setMarkingId] = useState<string | null>(null);
    const [markingAll, setMarkingAll] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const loadPage = useCallback(async (opts: { unread: boolean; cursor?: string | null; append?: boolean }) => {
        setError(null);
        if (opts.append) setIsLoadingMore(true);
        else setIsFiltering(true);
        try {
            const qs = new URLSearchParams({ limit: "20" });
            if (opts.unread) qs.set("unreadOnly", "true");
            if (opts.cursor) qs.set("cursor", opts.cursor);
            const res = await apiFetch<NotificationsResponse>(`/api/v1/notifications?${qs.toString()}`);
            setItems((cur) => (opts.append ? [...cur, ...res.items] : res.items));
            setNextCursor(res.nextCursor);
            setUnreadCount(res.unreadCount);
        } catch (err) {
            setError(describeError(err));
        } finally {
            setIsFiltering(false);
            setIsLoadingMore(false);
        }
    }, []);

    const handleFilterChange = (nextUnreadOnly: boolean) => {
        if (nextUnreadOnly === unreadOnly && !error) return;
        setUnreadOnly(nextUnreadOnly);
        void loadPage({ unread: nextUnreadOnly });
    };

    const handleMarkRead = async (id: string) => {
        setMarkingId(id);
        try {
            await apiFetch(`/api/v1/notifications/${id}/read`, { method: "POST" });
            const nowIso = new Date().toISOString();
            setItems((cur) =>
                unreadOnly
                    ? cur.filter((item) => item.id !== id)
                    : cur.map((item) => (item.id === id ? { ...item, readAt: nowIso } : item)),
            );
            setUnreadCount((c) => Math.max(0, c - 1));
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setMarkingId(null);
        }
    };

    const handleMarkAllRead = async () => {
        if (unreadCount === 0 || markingAll) return;
        setMarkingAll(true);
        try {
            await apiFetch("/api/v1/notifications/read-all", { method: "POST" });
            const nowIso = new Date().toISOString();
            setItems((cur) => (unreadOnly ? [] : cur.map((item) => ({ ...item, readAt: item.readAt ?? nowIso }))));
            setUnreadCount(0);
            toast.success("Đã đánh dấu tất cả thông báo là đã đọc.");
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setMarkingAll(false);
        }
    };

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-primary p-4 ring-1 ring-secondary">
                <div role="tablist" aria-label="Lọc thông báo" className="flex items-center gap-2">
                    <Button
                        color={!unreadOnly ? "primary" : "secondary"}
                        size="sm"
                        isDisabled={isFiltering}
                        onClick={() => handleFilterChange(false)}
                    >
                        Tất cả
                    </Button>
                    <Button
                        color={unreadOnly ? "primary" : "secondary"}
                        size="sm"
                        isDisabled={isFiltering}
                        onClick={() => handleFilterChange(true)}
                    >
                        Chưa đọc ({formatNumber(unreadCount)})
                    </Button>
                </div>
                <Button
                    color="secondary"
                    size="sm"
                    iconLeading={CheckDone01}
                    isDisabled={unreadCount === 0 || isFiltering}
                    isLoading={markingAll}
                    onClick={handleMarkAllRead}
                >
                    Đánh dấu đã đọc tất cả
                </Button>
            </div>

            {error ? (
                <div className="rounded-xl bg-primary ring-1 ring-secondary">
                    <ErrorState
                        title="Không tải được danh sách thông báo"
                        message={error}
                        onRetry={() => loadPage({ unread: unreadOnly })}
                        isRetrying={isFiltering}
                    />
                </div>
            ) : isFiltering ? (
                <div
                    role="status"
                    aria-busy="true"
                    aria-label="Đang tải thông báo"
                    className="flex flex-col divide-y divide-secondary overflow-hidden rounded-xl bg-primary ring-1 ring-secondary"
                >
                    {Array.from({ length: 5 }, (_, idx) => (
                        <div key={idx} className="flex items-start gap-3 p-4">
                            <div className="size-9 shrink-0 animate-pulse rounded-lg bg-tertiary motion-reduce:animate-none" />
                            <div className="flex flex-1 flex-col gap-2">
                                <div className="h-4 w-56 animate-pulse rounded bg-tertiary motion-reduce:animate-none" />
                                <div className="h-3.5 w-full max-w-xl animate-pulse rounded bg-tertiary motion-reduce:animate-none" />
                            </div>
                        </div>
                    ))}
                </div>
            ) : items.length === 0 ? (
                <div className="rounded-xl bg-primary ring-1 ring-secondary">
                    <EmptyState
                        icon={Bell01}
                        title={unreadOnly ? "Không còn thông báo chưa đọc" : "Chưa có thông báo nào"}
                        description={
                            unreadOnly
                                ? "Bạn đã xem hết tất cả thông báo mới."
                                : "Các cập nhật về đơn ứng tuyển, bài nộp, kết quả và lịch phỏng vấn sẽ xuất hiện tại đây."
                        }
                        action={
                            unreadOnly ? (
                                <Button color="secondary" size="sm" onClick={() => handleFilterChange(false)}>
                                    Xem tất cả thông báo
                                </Button>
                            ) : basePath ? (
                                <Button href={basePath} color="secondary" size="sm">
                                    Về trang tổng quan
                                </Button>
                            ) : undefined
                        }
                    />
                </div>
            ) : (
                <div className="overflow-hidden rounded-xl bg-primary ring-1 ring-secondary">
                    <ul aria-label="Danh sách thông báo" className="divide-y divide-secondary">
                        {items.map((item) => {
                            const isUnread = item.readAt === null;
                            const { icon: Icon, label } = getTypeMeta(item.type);
                            const href = resolveNotificationHref(item.link, basePath);
                            return (
                                <li
                                    key={item.id}
                                    className={cx(
                                        "flex flex-col gap-3 p-4 transition-colors duration-150 sm:flex-row sm:items-start sm:justify-between",
                                        isUnread ? "bg-secondary/60" : "bg-primary",
                                    )}
                                >
                                    <div className="flex min-w-0 flex-1 items-start gap-3">
                                        <span
                                            className={cx(
                                                "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg",
                                                isUnread
                                                    ? "bg-brand-secondary text-fg-brand-primary"
                                                    : "bg-secondary text-fg-quaternary",
                                            )}
                                        >
                                            <Icon className="size-4" aria-hidden="true" />
                                        </span>
                                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <p className={cx("text-sm text-primary", isUnread ? "font-semibold" : "font-medium")}>
                                                    {item.title}
                                                </p>
                                                <Badge color="gray" size="sm">
                                                    {label}
                                                </Badge>
                                                {isUnread && (
                                                    <Badge color="brand" size="sm">
                                                        Chưa đọc
                                                    </Badge>
                                                )}
                                            </div>
                                            <p className="text-sm text-secondary">{item.body}</p>
                                            <p className="tabular text-xs text-tertiary">
                                                <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pl-4">
                                        {href && (
                                            <Link
                                                href={href}
                                                onClick={() => {
                                                    if (isUnread) void handleMarkRead(item.id);
                                                }}
                                                className="inline-flex items-center rounded-lg px-2.5 py-1.5 text-sm font-semibold text-brand-secondary outline-brand transition hover:bg-secondary hover:text-brand-secondary_hover focus-visible:outline-2 focus-visible:outline-offset-2"
                                            >
                                                Xem chi tiết
                                            </Link>
                                        )}
                                        {isUnread && (
                                            <Button
                                                color="secondary"
                                                size="sm"
                                                iconLeading={Check}
                                                isLoading={markingId === item.id}
                                                onClick={() => handleMarkRead(item.id)}
                                            >
                                                Đã đọc
                                            </Button>
                                        )}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}

            {nextCursor && !error && !isFiltering && (
                <div className="flex justify-center pt-1">
                    <Button
                        color="secondary"
                        size="md"
                        iconTrailing={ChevronDown}
                        isLoading={isLoadingMore}
                        onClick={() => loadPage({ unread: unreadOnly, cursor: nextCursor, append: true })}
                    >
                        Tải thêm thông báo
                    </Button>
                </div>
            )}
        </div>
    );
}
