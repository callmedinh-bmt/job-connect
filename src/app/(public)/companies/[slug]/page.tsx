import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Briefcase01, Building07, Globe01, MarkerPin01, Users01 } from "@untitledui/icons";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { sanitizeChallengeHtml } from "@/components/challenge/sanitize";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDate, formatNumber, timeLeft } from "@/lib/datetime";
import type { WorkMode } from "@/modules/common/enums";
import { AppError } from "@/modules/common/errors";
import { WORK_MODE_LABEL } from "@/modules/common/labels";
import { getCompanyPublicProfile } from "@/modules/company/service";

interface PageProps {
    params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    try {
        const { company } = await getCompanyPublicProfile(slug);
        return {
            title: company.name,
            description: company.description
                ? company.description.slice(0, 160)
                : `Hồ sơ doanh nghiệp ${company.name} trên JobConnect.`,
        };
    } catch {
        return { title: "Không tìm thấy doanh nghiệp" };
    }
}

function safeExternalUrl(raw: string | null): string | null {
    if (!raw) return null;
    try {
        const url = new URL(raw.startsWith("http://") || raw.startsWith("https://") ? raw : `https://${raw}`);
        if (url.protocol === "https:" || url.protocol === "http:") return url.toString();
        return null;
    } catch {
        return null;
    }
}

export default async function CompanyPublicProfilePage({ params }: PageProps) {
    const { slug } = await params;

    let profile: Awaited<ReturnType<typeof getCompanyPublicProfile>>;
    try {
        profile = await getCompanyPublicProfile(slug);
    } catch (err) {
        if (err instanceof AppError && err.code === "NOT_FOUND") {
            notFound();
        }
        throw err;
    }

    const { company, stats, challenges } = profile;
    const websiteHref = safeExternalUrl(company.website);
    const descriptionHtml = sanitizeChallengeHtml(company.description);
    const initials = company.name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0])
        .join("")
        .toUpperCase();

    return (
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <nav aria-label="Đường dẫn" className="mb-5 flex flex-wrap items-center gap-2 text-xs text-tertiary">
                <Link href="/companies" className="hover:text-brand-secondary">
                    Doanh nghiệp
                </Link>
                <span aria-hidden="true">/</span>
                <span className="truncate font-medium text-primary">{company.name}</span>
            </nav>

            <div className="flex flex-col gap-6">
                <header className="rounded-xl border border-secondary bg-primary p-6">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="flex items-start gap-4">
                            {company.logoUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    src={company.logoUrl}
                                    alt={company.name}
                                    className="size-16 shrink-0 rounded-xl border border-secondary object-cover"
                                />
                            ) : (
                                <span className="flex size-16 shrink-0 items-center justify-center rounded-xl border border-secondary bg-secondary_subtle text-lg font-semibold text-primary">
                                    {initials || "DN"}
                                </span>
                            )}
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h1 className="text-2xl font-semibold tracking-tight text-primary">
                                        {company.name}
                                    </h1>
                                    <StatusBadge kind="company" status={company.status} size="sm" />
                                </div>

                                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-secondary">
                                    <span className="inline-flex items-center gap-1.5">
                                        <Building07 className="size-4 text-fg-quaternary" aria-hidden="true" />
                                        {company.industry}
                                    </span>
                                    {company.size && (
                                        <span className="inline-flex items-center gap-1.5">
                                            <Users01 className="size-4 text-fg-quaternary" aria-hidden="true" />
                                            Quy mô {company.size} nhân sự
                                        </span>
                                    )}
                                    {company.address && (
                                        <span className="inline-flex items-center gap-1.5">
                                            <MarkerPin01 className="size-4 text-fg-quaternary" aria-hidden="true" />
                                            {company.address}
                                        </span>
                                    )}
                                    {websiteHref && (
                                        <a
                                            href={websiteHref}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1.5 font-medium text-brand-secondary hover:underline"
                                        >
                                            <Globe01 className="size-4" aria-hidden="true" />
                                            {company.website}
                                        </a>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-secondary pt-5 sm:grid-cols-4">
                        <div>
                            <dt className="text-xs text-tertiary">Bài toán đang mở</dt>
                            <dd className="tabular mt-1 text-lg font-semibold text-primary">
                                {stats.openChallengesCount}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-xs text-tertiary">Sinh viên đã tuyển</dt>
                            <dd className="tabular mt-1 text-lg font-semibold text-primary">
                                {stats.hiredStudentsCount}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-xs text-tertiary">Trả kết quả đúng hạn</dt>
                            <dd className="tabular mt-1 text-lg font-semibold text-primary">
                                {stats.onTimeResultRate !== null ? (
                                    <>
                                        {formatNumber(stats.onTimeResultRate * 100, 1)}%
                                        <span className="ml-1.5 text-xs font-normal text-tertiary">
                                            ({stats.onTimeCount}/{stats.duePassedCount} bài)
                                        </span>
                                    </>
                                ) : (
                                    <span className="text-sm font-normal text-tertiary">Chưa có dữ liệu</span>
                                )}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-xs text-tertiary">Ngày xác minh</dt>
                            <dd className="tabular mt-1 text-sm font-medium text-primary">
                                {company.verifiedAt ? formatDate(company.verifiedAt) : "Chưa xác minh"}
                            </dd>
                        </div>
                    </dl>
                </header>

                <section aria-labelledby="company-about" className="rounded-xl border border-secondary bg-primary p-6">
                    <h2 id="company-about" className="text-lg font-semibold text-primary">
                        Giới thiệu doanh nghiệp
                    </h2>
                    {descriptionHtml ? (
                        <div
                            className="prose prose-sm mt-3 max-w-none text-secondary"
                            dangerouslySetInnerHTML={{ __html: descriptionHtml }}
                        />
                    ) : (
                        <p className="mt-2 text-sm text-tertiary">Doanh nghiệp chưa cập nhật phần giới thiệu chi tiết.</p>
                    )}
                </section>

                <section aria-labelledby="company-challenges" className="flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-2">
                        <h2 id="company-challenges" className="text-lg font-semibold text-primary">
                            Bài toán đã đăng ({challenges.length})
                        </h2>
                        <Button href="/challenges" color="tertiary" size="sm">
                            Xem tất cả bài toán →
                        </Button>
                    </div>

                    {challenges.length === 0 ? (
                        <div className="rounded-xl border border-secondary bg-primary">
                            <EmptyState
                                icon={Briefcase01}
                                title="Chưa có bài toán công khai"
                                description="Doanh nghiệp hiện chưa có bài toán nào được công bố."
                                action={
                                    <Button href="/challenges" color="secondary" size="sm">
                                        Khám phá bài toán khác
                                    </Button>
                                }
                            />
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                            {challenges.map((ch) => (
                                <article
                                    key={ch.id}
                                    className="flex flex-col justify-between gap-3 rounded-xl border border-secondary bg-primary p-5 transition hover:border-primary"
                                >
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <StatusBadge kind="challenge" status={ch.status} size="sm" />
                                            <Badge size="sm" type="color" color="gray">
                                                {ch.field}
                                            </Badge>
                                        </div>
                                        <h3 className="mt-2 text-base font-semibold text-primary">
                                            <Link
                                                href={`/challenges/${ch.id}`}
                                                className="transition hover:text-brand-secondary"
                                            >
                                                {ch.title}
                                            </Link>
                                        </h3>
                                        {ch.summary && (
                                            <p className="mt-1.5 line-clamp-2 text-sm text-secondary">{ch.summary}</p>
                                        )}
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-secondary pt-3 text-xs text-tertiary">
                                        <div className="tabular flex flex-wrap items-center gap-3">
                                            <span>{WORK_MODE_LABEL[ch.workMode as WorkMode]}</span>
                                            <span>{ch.positions} vị trí</span>
                                            <span>{ch.candidateSlots} suất làm bài</span>
                                        </div>
                                        <span className="tabular font-medium text-secondary">
                                            Hạn nộp: {ch.applyDeadline ? timeLeft(ch.applyDeadline) : "—"}
                                        </span>
                                    </div>
                                </article>
                            ))}
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
