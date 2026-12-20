"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Bookmark, Building02, Clock, MarkerPin01, Trash01 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { CursorPagination } from "@/components/shared/cursor-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast";
import { apiFetch, describeError } from "@/components/shared/use-api";
import { formatDateTime } from "@/lib/datetime";
import type { ChallengeStatus, WorkMode } from "@/modules/common/enums";
import { WORK_MODE_LABEL } from "@/modules/common/labels";

export interface SavedChallengeItem {
    challengeId: string;
    title: string;
    summary: string;
    status: ChallengeStatus;
    field: string;
    workMode: WorkMode;
    location: string;
    estimatedHours: number;
    applyDeadline: string | null;
    companyId: string;
    companyName: string;
    bookmarkedAt: string;
}

export function SavedChallengesView({
    initialItems,
    nextCursor,
}: {
    initialItems: SavedChallengeItem[];
    nextCursor: string | null;
}) {
    const router = useRouter();
    const toast = useToast();
    const [items, setItems] = useState<SavedChallengeItem[]>(initialItems);
    const [removingId, setRemovingId] = useState<string | null>(null);

    const handleRemove = async (item: SavedChallengeItem) => {
        setRemovingId(item.challengeId);
        try {
            await apiFetch(`/api/v1/bookmarks/${item.challengeId}`, { method: "POST" });
            setItems((cur) => cur.filter((x) => x.challengeId !== item.challengeId));
            toast.success(`Đã bỏ lưu bài toán "${item.title}".`);
            router.refresh();
        } catch (err) {
            toast.error(describeError(err));
        } finally {
            setRemovingId(null);
        }
    };

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Bài toán đã lưu"
                description="Danh sách bài toán bạn đã đánh dấu để xem lại hoặc chuẩn bị hồ sơ ứng tuyển."
                actions={
                    <Button href="/student/challenges" color="secondary" size="sm" iconTrailing={ArrowRight}>
                        Khám phá thêm
                    </Button>
                }
            />

            {items.length === 0 ? (
                <div className="rounded-xl bg-primary ring-1 ring-secondary">
                    <EmptyState
                        icon={Bookmark}
                        title="Bạn chưa lưu bài toán nào"
                        description="Bấm nút Lưu trên các bài toán bạn quan tâm để theo dõi hạn ứng tuyển dễ dàng hơn."
                        action={
                            <Button href="/student/challenges" size="md" iconTrailing={ArrowRight}>
                                Tìm bài toán
                            </Button>
                        }
                    />
                </div>
            ) : (
                <>
                    <ul className="flex flex-col gap-3">
                        {items.map((item) => (
                            <li
                                key={item.challengeId}
                                className="flex flex-col gap-4 rounded-xl bg-primary p-5 ring-1 ring-secondary sm:flex-row sm:items-start sm:justify-between"
                            >
                                <div className="flex min-w-0 flex-1 flex-col gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Link
                                            href={`/challenges/${item.challengeId}`}
                                            className="text-md font-semibold text-brand-secondary hover:underline"
                                        >
                                            {item.title}
                                        </Link>
                                        <StatusBadge kind="challenge" status={item.status} size="sm" />
                                        <Badge color="gray" size="sm">
                                            {item.field}
                                        </Badge>
                                    </div>

                                    {item.summary && (
                                        <p className="line-clamp-2 text-sm text-secondary">{item.summary}</p>
                                    )}

                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-tertiary">
                                        <span className="inline-flex items-center gap-1">
                                            <Building02 className="size-3.5" aria-hidden="true" />
                                            {item.companyName}
                                        </span>
                                        <span className="inline-flex items-center gap-1">
                                            <MarkerPin01 className="size-3.5" aria-hidden="true" />
                                            {WORK_MODE_LABEL[item.workMode] ?? item.workMode}
                                            {item.location ? ` · ${item.location}` : ""}
                                        </span>
                                        <span className="tabular inline-flex items-center gap-1">
                                            <Clock className="size-3.5" aria-hidden="true" />
                                            Ước tính {item.estimatedHours} giờ
                                        </span>
                                        {item.applyDeadline && (
                                            <span className="tabular">
                                                Hạn ứng tuyển: {formatDateTime(item.applyDeadline)}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="flex shrink-0 flex-wrap items-center gap-2">
                                    <Button
                                        href={`/challenges/${item.challengeId}`}
                                        color="secondary"
                                        size="sm"
                                        iconTrailing={ArrowRight}
                                    >
                                        Xem đề bài
                                    </Button>
                                    <Button
                                        color="tertiary"
                                        size="sm"
                                        iconLeading={Trash01}
                                        isLoading={removingId === item.challengeId}
                                        onClick={() => handleRemove(item)}
                                    >
                                        Bỏ lưu
                                    </Button>
                                </div>
                            </li>
                        ))}
                    </ul>

                    <CursorPagination nextCursor={nextCursor} shown={items.length} />
                </>
            )}
        </div>
    );
}
