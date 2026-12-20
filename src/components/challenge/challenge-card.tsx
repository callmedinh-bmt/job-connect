"use client";

import { useState } from "react";
import Link from "next/link";
import { Bookmark, Building07, Clock, MarkerPin01, Users01, Briefcase01 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { AiScore } from "@/components/shared/ai-score";
import { useToast } from "@/components/shared/toast";
import { describeError, useApiMutation } from "@/components/shared/use-api";
import { formatDate, timeLeft } from "@/lib/datetime";
import { WORK_MODE_LABEL } from "@/modules/common/labels";
import { cx } from "@/utils/cx";
import { fitScoreLabel, formatBenefitRange, type PublicChallengeCardItem } from "./types";

export interface ChallengeCardProps {
    item: PublicChallengeCardItem;
    isStudent: boolean;
    canBookmark: boolean;
    aiStatus: "ready" | "computing" | "disabled";
}

export function ChallengeCard({ item, isStudent, canBookmark, aiStatus }: ChallengeCardProps) {
    const toast = useToast();
    const [bookmarked, setBookmarked] = useState(item.bookmarked);
    const bookmarkMutation = useApiMutation<undefined, { bookmarked: boolean }>(
        `/api/v1/challenges/${item.id}/bookmark`,
        "POST",
    );

    const handleToggleBookmark = async () => {
        const next = !bookmarked;
        setBookmarked(next);
        try {
            const res = await bookmarkMutation.run();
            if (res && typeof res.bookmarked === "boolean") {
                setBookmarked(res.bookmarked);
                toast.success(res.bookmarked ? "Đã lưu bài toán." : "Đã bỏ lưu bài toán.");
            }
        } catch (err) {
            setBookmarked(!next);
            toast.error(describeError(err));
        }
    };

    const visibleSkills = item.skills.slice(0, 5);
    const extraSkills = Math.max(0, item.skills.length - visibleSkills.length);
    const deadlineText = timeLeft(item.applyDeadline);
    const isExpired = deadlineText === "đã quá hạn";

    return (
        <article className="flex flex-col justify-between gap-4 rounded-xl border border-secondary bg-primary p-5 transition duration-150 hover:border-primary">
            <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-tertiary">
                            <Link
                                href={`/companies/${item.companySlug}`}
                                className="inline-flex items-center gap-1.5 font-medium text-secondary transition hover:text-brand-secondary"
                            >
                                <Building07 className="size-3.5 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                <span className="truncate">{item.companyName}</span>
                            </Link>
                            <span aria-hidden="true">·</span>
                            <span>{item.field}</span>
                        </div>
                        <h2 className="mt-1.5 text-base font-semibold leading-snug text-primary">
                            <Link
                                href={`/challenges/${item.id}`}
                                className="rounded outline-brand transition hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2"
                            >
                                {item.title}
                            </Link>
                        </h2>
                    </div>

                    {canBookmark && (
                        <button
                            type="button"
                            onClick={handleToggleBookmark}
                            disabled={bookmarkMutation.isLoading}
                            aria-pressed={bookmarked}
                            aria-label={bookmarked ? "Bỏ lưu bài toán" : "Lưu bài toán"}
                            className={cx(
                                "inline-flex size-9 shrink-0 items-center justify-center rounded-lg border outline-brand transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2",
                                bookmarked
                                    ? "border-brand bg-brand-primary_alt text-brand-secondary"
                                    : "border-secondary bg-primary text-fg-quaternary hover:bg-primary_hover hover:text-secondary",
                            )}
                        >
                            <Bookmark className={cx("size-4", bookmarked && "fill-current")} aria-hidden="true" />
                        </button>
                    )}
                </div>

                {item.summary && (
                    <p className="line-clamp-2 text-sm leading-relaxed text-secondary">{item.summary}</p>
                )}

                {visibleSkills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                        {visibleSkills.map((sk) => (
                            <Badge
                                key={sk.skillId}
                                size="sm"
                                type="color"
                                color={sk.kind === "REQUIRED" ? "brand" : "gray"}
                            >
                                {sk.name}
                            </Badge>
                        ))}
                        {extraSkills > 0 && (
                            <Badge size="sm" type="color" color="gray">
                                +{extraSkills}
                            </Badge>
                        )}
                    </div>
                )}
            </div>

            <div className="flex flex-col gap-3 border-t border-secondary pt-3.5">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-tertiary">
                    <span className="inline-flex items-center gap-1">
                        <Briefcase01 className="size-3.5 text-fg-quaternary" aria-hidden="true" />
                        {WORK_MODE_LABEL[item.workMode]}
                    </span>
                    {item.location && (
                        <span className="inline-flex items-center gap-1">
                            <MarkerPin01 className="size-3.5 text-fg-quaternary" aria-hidden="true" />
                            {item.location}
                        </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                        <Clock className="size-3.5 text-fg-quaternary" aria-hidden="true" />
                        Ước tính {item.estimatedHours} giờ
                    </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-primary">
                        {formatBenefitRange(item.benefitType, item.benefitMin, item.benefitMax)}
                    </span>
                    <span
                        className={cx(
                            "tabular inline-flex items-center gap-1 font-medium",
                            isExpired ? "text-error-primary" : "text-secondary",
                        )}
                        title={item.applyDeadline ? `Hạn ứng tuyển: ${formatDate(item.applyDeadline)}` : undefined}
                    >
                        Hạn nộp: {deadlineText}
                    </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-tertiary">
                    <div className="tabular flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1">
                            <Users01 className="size-3.5 text-fg-quaternary" aria-hidden="true" />
                            {item.positions} vị trí
                        </span>
                        <span>{item.candidateSlots} suất làm bài</span>
                        <span>{item.applicationsCount} đơn</span>
                    </div>

                    <Link
                        href={`/challenges/${item.id}`}
                        className="text-xs font-semibold text-brand-secondary transition hover:text-brand-secondary_hover"
                    >
                        Xem chi tiết →
                    </Link>
                </div>

                {isStudent && (
                    <div className="border-t border-secondary pt-3">
                        <AiScore
                            size="sm"
                            score={item.fitScore}
                            status={aiStatus === "disabled" ? "disabled" : item.fitScore === null ? "computing" : "ready"}
                            label={item.fitScore !== null ? fitScoreLabel(item.fitScore) : "Phù hợp"}
                        />
                    </div>
                )}
            </div>
        </article>
    );
}
