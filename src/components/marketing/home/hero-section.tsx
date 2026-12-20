"use client";

import type { ReactNode } from "react";
import { ArrowRight, SearchLg } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { SmokeBackdrop } from "@/components/three/smoke-backdrop";

export interface HeroSectionProps {
    isAuthenticated: boolean;
    dashboardHref?: string;
    statsSlot: ReactNode;
}

export function HeroSection({ isAuthenticated, dashboardHref, statsSlot }: HeroSectionProps) {
    return (
        <section className="relative isolate overflow-hidden border-b border-secondary bg-primary">
            <SmokeBackdrop />

            <div className="relative z-10 mx-auto max-w-container px-4 pt-14 pb-12 sm:px-6 sm:pt-20 sm:pb-16 lg:px-8 lg:pt-24 lg:pb-20">
                <div className="max-w-3xl">
                    <h1 className="text-display-md font-semibold tracking-tight text-balance text-primary sm:text-display-lg lg:text-display-xl">
                        Tuyển dụng sinh viên PTIT qua bài toán thực tế của doanh nghiệp
                    </h1>

                    <p className="mt-5 max-w-2xl text-md leading-relaxed text-secondary sm:text-lg">
                        Chứng minh năng lực bằng sản phẩm thật thay vì chỉ một bản CV. Bảng tiêu chí chấm công bố trước,
                        quyền sở hữu bài làm thuộc về sinh viên theo mặc định và nhà trường giám sát xuyên suốt.
                    </p>

                    <form
                        action="/challenges"
                        method="get"
                        role="search"
                        aria-label="Tìm bài toán tuyển dụng"
                        className="mt-8 flex flex-col gap-2.5 sm:flex-row sm:items-stretch"
                    >
                        <div className="relative flex-1">
                            <label htmlFor="home-challenge-search" className="sr-only">
                                Tìm bài toán theo kỹ năng, lĩnh vực hoặc doanh nghiệp
                            </label>
                            <SearchLg
                                className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-fg-quaternary"
                                aria-hidden="true"
                            />
                            <input
                                id="home-challenge-search"
                                name="q"
                                type="search"
                                placeholder="Tìm theo kỹ năng (React, Python, AI...), lĩnh vực hoặc tên bài toán"
                                className="h-12 w-full rounded-lg border border-primary bg-primary pr-4 pl-11 text-md text-primary shadow-xs placeholder:text-placeholder focus:border-brand focus:outline-none"
                            />
                        </div>
                        <Button type="submit" size="xl" color="primary" iconTrailing={ArrowRight} className="shrink-0">
                            Tìm bài toán
                        </Button>
                    </form>

                    <div className="mt-6 flex flex-wrap items-center gap-3">
                        <Button href="/challenges" size="lg" color="secondary">
                            Xem tất cả bài toán
                        </Button>
                        {isAuthenticated && dashboardHref ? (
                            <Button href={dashboardHref} size="lg" color="tertiary" iconTrailing={ArrowRight}>
                                Vào bảng điều khiển
                            </Button>
                        ) : (
                            <>
                                <Button href="/register" size="lg" color="tertiary">
                                    Đăng ký tài khoản
                                </Button>
                                <Button href="/login" size="lg" color="link-gray" className="px-2">
                                    Đăng nhập
                                </Button>
                            </>
                        )}
                    </div>
                </div>

                {statsSlot}
            </div>
        </section>
    );
}
