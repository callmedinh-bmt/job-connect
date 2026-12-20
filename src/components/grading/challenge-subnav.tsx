import Link from "next/link";
import { ArrowLeft } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { StatusBadge } from "@/components/shared/status-badge";
import type { ChallengeNavContext } from "./types";

export type ChallengeSubnavActive = "grading" | "ranking" | "interviews";

interface ChallengeSubnavProps {
    challenge: ChallengeNavContext;
    active: ChallengeSubnavActive;
    backHref?: string;
    backLabel?: string;
}

/** Thanh điều hướng con thống nhất cho các màn hình vận hành bài toán (Chấm bài, Xếp hạng, Phỏng vấn). */
export function ChallengeSubnav({
    challenge,
    active,
    backHref,
    backLabel = "Quay lại bài toán",
}: ChallengeSubnavProps) {
    const base = `/company/challenges/${challenge.id}`;
    const resolvedBackHref = backHref ?? base;

    const tabs: {
        key: string;
        label: string;
        href: string;
        badge?: { value: number; color: "gray" | "brand" };
        isActive: boolean;
    }[] = [
        { key: "overview", label: "Tổng quan", href: base, isActive: false },
        {
            key: "applicants",
            label: "Ứng viên",
            href: `${base}/applicants`,
            badge: { value: challenge.stats.applicationsCount, color: "gray" },
            isActive: false,
        },
        {
            key: "grading",
            label: "Chấm bài",
            href: `${base}/grading`,
            badge:
                challenge.stats.pendingGradingCount > 0
                    ? { value: challenge.stats.pendingGradingCount, color: "brand" }
                    : undefined,
            isActive: active === "grading",
        },
        {
            key: "ranking",
            label: "Xếp hạng",
            href: `${base}/ranking`,
            isActive: active === "ranking",
        },
        {
            key: "interviews",
            label: "Phỏng vấn",
            href: `${base}/interviews`,
            badge:
                challenge.stats.interviewsCount > 0
                    ? { value: challenge.stats.interviewsCount, color: "gray" }
                    : undefined,
            isActive: active === "interviews",
        },
    ];

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                    href={resolvedBackHref}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-tertiary transition hover:text-primary"
                >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    {backLabel}
                </Link>
                <div className="flex items-center gap-2 text-xs text-tertiary">
                    <span className="truncate max-w-xs font-medium text-secondary">{challenge.title}</span>
                    <StatusBadge kind="challenge" status={challenge.status} size="sm" />
                </div>
            </div>

            <nav aria-label="Phân mục quản lý bài toán" className="border-b border-secondary">
                <ul className="-mb-px flex flex-wrap items-center gap-1">
                    {tabs.map((tab) => (
                        <li key={tab.key}>
                            <Link
                                href={tab.href}
                                aria-current={tab.isActive ? "page" : undefined}
                                className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-brand ${
                                    tab.isActive
                                        ? "border-fg-brand-primary_alt text-brand-secondary"
                                        : "border-transparent text-tertiary hover:text-primary"
                                }`}
                            >
                                {tab.label}
                                {tab.badge && (
                                    <Badge size="sm" type="pill-color" color={tab.badge.color}>
                                        {tab.badge.value}
                                    </Badge>
                                )}
                            </Link>
                        </li>
                    ))}
                </ul>
            </nav>
        </div>
    );
}
