"use client";

import Link from "next/link";
import { ArrowRight, Briefcase01, Clock, MarkerPin01, Users01 } from "@untitledui/icons";
import type { HomeChallengeItem } from "@/app/(public)/home-data";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { EmptyState } from "@/components/shared/empty-state";
import { formatVnd, timeLeft } from "@/lib/datetime";
import type { WorkMode } from "@/modules/common/enums";

const WORK_MODE_LABEL: Record<WorkMode, string> = {
    ONSITE: "Tại văn phòng",
    REMOTE: "Từ xa",
    HYBRID: "Linh hoạt",
};

function formatBenefit(item: HomeChallengeItem): string {
    if (item.benefitMin != null && item.benefitMax != null) {
        if (item.benefitMin === item.benefitMax) return formatVnd(item.benefitMin);
        return `${formatVnd(item.benefitMin)} – ${formatVnd(item.benefitMax)}`;
    }
    if (item.benefitMin != null) return `Từ ${formatVnd(item.benefitMin)}`;
    if (item.benefitMax != null) return `Đến ${formatVnd(item.benefitMax)}`;
    return item.benefitType || "Trao đổi trực tiếp";
}

export interface OpenChallengesSectionProps {
    challenges: HomeChallengeItem[];
}

export function OpenChallengesSection({ challenges }: OpenChallengesSectionProps) {
    return (
        <section className="border-b border-secondary bg-primary py-16 sm:py-20 lg:py-24">
            <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="max-w-2xl">
                        <h2 className="text-display-xs font-semibold tracking-tight text-primary sm:text-display-sm">
                            Bài toán đang mở ứng tuyển
                        </h2>
                        <p className="mt-2.5 text-md text-tertiary">
                            Mọi bài toán đều đã qua nhà trường kiểm duyệt về phạm vi, thời lượng và tiêu chí chấm điểm.
                        </p>
                    </div>
                    <Button href="/challenges" size="md" color="secondary" iconTrailing={ArrowRight} className="w-max shrink-0">
                        Xem tất cả bài toán
                    </Button>
                </div>

                {challenges.length === 0 ? (
                    <div className="mt-8 rounded-2xl border border-secondary bg-secondary/40">
                        <EmptyState
                            icon={Briefcase01}
                            title="Hiện chưa có bài toán nào đang mở"
                            description="Bạn có thể xem danh sách bài toán sắp mở hoặc đăng ký tài khoản để nhận thông báo ngay khi có đề mới."
                            action={
                                <div className="flex flex-wrap justify-center gap-3">
                                    <Button href="/challenges" size="md" color="secondary">
                                        Mở trang bài toán
                                    </Button>
                                    <Button href="/register" size="md" color="primary">
                                        Đăng ký nhận thông báo
                                    </Button>
                                </div>
                            }
                        />
                    </div>
                ) : (
                    <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                        {challenges.map((item) => {
                            const visibleSkills = item.skills.slice(0, 4);
                            const remainingSkills = Math.max(0, item.skills.length - visibleSkills.length);

                            return (
                                <article
                                    key={item.id}
                                    className="flex flex-col justify-between rounded-2xl border border-secondary bg-primary p-5 transition duration-150 hover:border-primary"
                                >
                                    <div>
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <Link
                                                href={`/companies/${item.companySlug}`}
                                                className="truncate text-sm font-medium text-brand-secondary hover:text-brand-secondary_hover hover:underline"
                                            >
                                                {item.companyName}
                                            </Link>
                                            <div className="flex items-center gap-1.5">
                                                {item.fitScore != null && (
                                                    <Badge color="brand" size="sm">
                                                        {Math.round(item.fitScore)}% phù hợp (AI gợi ý)
                                                    </Badge>
                                                )}
                                                <Badge color="gray" size="sm">
                                                    {WORK_MODE_LABEL[item.workMode] ?? item.workMode}
                                                </Badge>
                                            </div>
                                        </div>

                                        <h3 className="mt-2.5 text-lg font-semibold text-primary">
                                            <Link
                                                href={`/challenges/${item.id}`}
                                                className="line-clamp-2 rounded outline-brand hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2"
                                            >
                                                {item.title}
                                            </Link>
                                        </h3>

                                        {item.summary && (
                                            <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-tertiary">
                                                {item.summary}
                                            </p>
                                        )}

                                        {visibleSkills.length > 0 && (
                                            <div className="mt-4 flex flex-wrap gap-1.5">
                                                {visibleSkills.map((skill) => (
                                                    <Badge key={skill.skillId} type="color" color="gray" size="sm">
                                                        {skill.name}
                                                    </Badge>
                                                ))}
                                                {remainingSkills > 0 && (
                                                    <Badge type="color" color="gray" size="sm">
                                                        +{remainingSkills}
                                                    </Badge>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    <div className="mt-5 space-y-3 border-t border-secondary pt-4">
                                        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs text-tertiary">
                                            <span className="inline-flex items-center gap-1.5">
                                                <MarkerPin01 className="size-3.5 text-fg-quaternary" aria-hidden="true" />
                                                <span className="truncate">{item.location || item.field}</span>
                                            </span>
                                            <span className="tabular inline-flex items-center gap-1.5">
                                                <Clock className="size-3.5 text-fg-quaternary" aria-hidden="true" />
                                                Hạn nộp: {timeLeft(item.applyDeadline)}
                                            </span>
                                        </div>

                                        <div className="flex items-center justify-between gap-2 text-xs">
                                            <span className="tabular font-semibold text-primary">{formatBenefit(item)}</span>
                                            <span className="tabular inline-flex items-center gap-1 text-tertiary">
                                                <Users01 className="size-3.5 text-fg-quaternary" aria-hidden="true" />
                                                {item.positions} vị trí · {item.applicationsCount}/{item.candidateSlots} đơn
                                            </span>
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </div>
        </section>
    );
}
