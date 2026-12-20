"use client";

import Link from "next/link";
import { ArrowRight, Award01 } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDateTime, formatNumber } from "@/lib/datetime";
import type { AppealStatus, ApplicationStatus } from "@/modules/common/enums";

export interface PublishedResultSummary {
    applicationId: string;
    challengeId: string;
    challengeTitle: string;
    companyName: string;
    applicationStatus: ApplicationStatus;
    total: number | null;
    rank: number | null;
    publishedAt: string;
    appealStatus: AppealStatus | null;
}

export function StudentResultsListView({ items }: { items: PublishedResultSummary[] }) {
    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Kết quả bài làm"
                description="Xem điểm chi tiết từng tiêu chí, thứ hạng và nhận xét từ hội đồng chấm cho các bài toán đã công bố kết quả."
            />

            {items.length === 0 ? (
                <div className="rounded-xl bg-primary ring-1 ring-secondary">
                    <EmptyState
                        icon={Award01}
                        title="Chưa có kết quả nào được công bố"
                        description="Kết quả chấm điểm sẽ hiển thị tại đây ngay khi doanh nghiệp công bố chính thức."
                        action={
                            <Button href="/student/applications" color="secondary" size="sm" iconTrailing={ArrowRight}>
                                Xem đơn ứng tuyển
                            </Button>
                        }
                    />
                </div>
            ) : (
                <div className="overflow-hidden rounded-xl bg-primary ring-1 ring-secondary">
                    <div className="hidden overflow-x-auto md:block">
                        <table className="w-full border-collapse text-left">
                            <thead className="border-b border-secondary bg-secondary text-xs font-medium text-tertiary">
                                <tr>
                                    <th scope="col" className="px-4 py-3">Bài toán / Doanh nghiệp</th>
                                    <th scope="col" className="px-4 py-3 text-right">Tổng điểm</th>
                                    <th scope="col" className="px-4 py-3 text-right">Thứ hạng</th>
                                    <th scope="col" className="px-4 py-3">Trạng thái đơn</th>
                                    <th scope="col" className="px-4 py-3">Phúc tra</th>
                                    <th scope="col" className="px-4 py-3">Công bố lúc</th>
                                    <th scope="col" className="px-4 py-3 text-right">Chi tiết</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-secondary text-sm">
                                {items.map((item) => (
                                    <tr key={item.applicationId} className="transition-colors hover:bg-secondary/50">
                                        <td className="px-4 py-3.5">
                                            <div className="flex flex-col gap-0.5">
                                                <Link
                                                    href={`/student/results/${item.applicationId}`}
                                                    className="font-semibold text-brand-secondary hover:underline"
                                                >
                                                    {item.challengeTitle}
                                                </Link>
                                                <span className="text-xs text-tertiary">{item.companyName}</span>
                                            </div>
                                        </td>
                                        <td className="tabular px-4 py-3.5 text-right font-semibold text-primary">
                                            {item.total !== null ? `${formatNumber(item.total, 2)} / 10` : "—"}
                                        </td>
                                        <td className="tabular px-4 py-3.5 text-right text-secondary">
                                            {item.rank !== null ? `#${item.rank}` : "—"}
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <StatusBadge kind="application" status={item.applicationStatus} size="sm" />
                                        </td>
                                        <td className="px-4 py-3.5">
                                            {item.appealStatus ? (
                                                <StatusBadge kind="appeal" status={item.appealStatus} size="sm" />
                                            ) : (
                                                <span className="text-xs text-tertiary">Không có</span>
                                            )}
                                        </td>
                                        <td className="tabular px-4 py-3.5 text-tertiary">
                                            {formatDateTime(item.publishedAt)}
                                        </td>
                                        <td className="px-4 py-3.5 text-right">
                                            <Button
                                                href={`/student/results/${item.applicationId}`}
                                                color="secondary"
                                                size="sm"
                                                iconTrailing={ArrowRight}
                                            >
                                                Xem chi tiết
                                            </Button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <ul className="divide-y divide-secondary md:hidden">
                        {items.map((item) => (
                            <li key={item.applicationId} className="flex flex-col gap-3 p-4">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <Link
                                            href={`/student/results/${item.applicationId}`}
                                            className="font-semibold text-brand-secondary hover:underline"
                                        >
                                            {item.challengeTitle}
                                        </Link>
                                        <p className="text-xs text-tertiary">{item.companyName}</p>
                                    </div>
                                    <StatusBadge kind="application" status={item.applicationStatus} size="sm" />
                                </div>
                                <dl className="grid grid-cols-2 gap-3 text-sm">
                                    <div>
                                        <dt className="text-xs text-tertiary">Tổng điểm</dt>
                                        <dd className="tabular font-semibold text-primary">
                                            {item.total !== null ? `${formatNumber(item.total, 2)} / 10` : "—"}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-tertiary">Thứ hạng</dt>
                                        <dd className="tabular font-medium text-primary">
                                            {item.rank !== null ? `#${item.rank}` : "—"}
                                        </dd>
                                    </div>
                                </dl>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    {item.appealStatus ? (
                                        <StatusBadge kind="appeal" status={item.appealStatus} size="sm" />
                                    ) : (
                                        <span className="tabular text-xs text-tertiary">
                                            Công bố: {formatDateTime(item.publishedAt)}
                                        </span>
                                    )}
                                    <Button
                                        href={`/student/results/${item.applicationId}`}
                                        color="secondary"
                                        size="sm"
                                        iconTrailing={ArrowRight}
                                    >
                                        Xem chi tiết
                                    </Button>
                                </div>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}
