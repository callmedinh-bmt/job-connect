"use client";

import Link from "next/link";
import { ArrowUpRight, Building07, CheckVerified02, MarkerPin01 } from "@untitledui/icons";
import type { HomeVerifiedCompany } from "@/app/(public)/home-data";
import { BadgeWithIcon } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { EmptyState } from "@/components/shared/empty-state";
import { formatNumber } from "@/lib/datetime";

export interface VerifiedCompaniesSectionProps {
    companies: HomeVerifiedCompany[];
}

export function VerifiedCompaniesSection({ companies }: VerifiedCompaniesSectionProps) {
    return (
        <section className="border-b border-secondary bg-secondary py-16 sm:py-20 lg:py-24">
            <div className="mx-auto max-w-container px-4 sm:px-6 lg:px-8">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="max-w-2xl">
                        <h2 className="text-display-xs font-semibold tracking-tight text-primary sm:text-display-sm">
                            Doanh nghiệp đã xác minh
                        </h2>
                        <p className="mt-2.5 text-md text-tertiary">
                            Hồ sơ doanh nghiệp đã được nhà trường kiểm tra thông tin pháp lý trước khi đăng bài toán tuyển dụng.
                        </p>
                    </div>
                    <Button href="/register" size="md" color="secondary" className="w-max shrink-0">
                        Đăng ký doanh nghiệp
                    </Button>
                </div>

                {companies.length === 0 ? (
                    <div className="mt-8 rounded-2xl border border-secondary bg-primary">
                        <EmptyState
                            icon={Building07}
                            title="Chưa có doanh nghiệp nào được xác minh"
                            description="Doanh nghiệp có thể đăng ký tài khoản và gửi hồ sơ xác minh để bắt đầu đăng bài toán tuyển dụng."
                            action={
                                <Button href="/register" size="md" color="primary">
                                    Đăng ký doanh nghiệp
                                </Button>
                            }
                        />
                    </div>
                ) : (
                    <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {companies.map((company) => (
                            <article
                                key={company.id}
                                className="flex flex-col justify-between rounded-2xl border border-secondary bg-primary p-5 transition duration-150 hover:border-primary"
                            >
                                <div>
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex min-w-0 items-center gap-3">
                                            <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-secondary bg-secondary text-fg-tertiary">
                                                {company.logoUrl ? (
                                                    // eslint-disable-next-line @next/next/no-img-element
                                                    <img
                                                        src={company.logoUrl}
                                                        alt=""
                                                        className="size-full object-cover"
                                                    />
                                                ) : (
                                                    <Building07 className="size-5" aria-hidden="true" />
                                                )}
                                            </span>
                                            <div className="min-w-0">
                                                <h3 className="truncate text-md font-semibold text-primary">
                                                    <Link
                                                        href={`/companies/${company.slug}`}
                                                        className="rounded outline-brand hover:text-brand-secondary focus-visible:outline-2 focus-visible:outline-offset-2"
                                                    >
                                                        {company.name}
                                                    </Link>
                                                </h3>
                                                <p className="truncate text-xs text-tertiary">
                                                    {company.industry} · Quy mô {company.size}
                                                </p>
                                            </div>
                                        </div>
                                        <BadgeWithIcon color="success" size="sm" iconLeading={CheckVerified02} className="shrink-0">
                                            Đã xác minh
                                        </BadgeWithIcon>
                                    </div>

                                    {company.description && (
                                        <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-tertiary">
                                            {company.description}
                                        </p>
                                    )}
                                </div>

                                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-secondary pt-3.5 text-xs text-tertiary">
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                        <span className="tabular font-medium text-secondary">
                                            {formatNumber(company.openChallengesCount)} bài đang mở
                                        </span>
                                        <span className="tabular">
                                            {formatNumber(company.hiredStudentsCount)} đã tuyển
                                        </span>
                                    </div>
                                    {company.address ? (
                                        <span className="inline-flex max-w-[180px] items-center gap-1 truncate">
                                            <MarkerPin01 className="size-3.5 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                            <span className="truncate">{company.address}</span>
                                        </span>
                                    ) : (
                                        <Link
                                            href={`/companies/${company.slug}`}
                                            className="inline-flex items-center gap-1 font-medium text-brand-secondary hover:underline"
                                        >
                                            Hồ sơ
                                            <ArrowUpRight className="size-3.5" aria-hidden="true" />
                                        </Link>
                                    )}
                                </div>
                            </article>
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
}
