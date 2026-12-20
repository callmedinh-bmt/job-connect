"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Menu01, XClose } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { brand } from "@/config/brand";
import type { UserRole } from "@/modules/common/enums";
import { ROLE_LABEL } from "@/modules/common/labels";
import { cx } from "@/utils/cx";

export interface SiteHeaderActor {
    name: string;
    role: UserRole;
    dashboardHref: string;
}

export interface SiteHeaderProps {
    actor: SiteHeaderActor | null;
    hasLogo?: boolean;
}

const NAV_ITEMS = [
    { href: "/challenges", label: "Bài toán" },
    { href: "/companies", label: "Doanh nghiệp" },
] as const;

export function SiteHeader({ actor, hasLogo = false }: SiteHeaderProps) {
    const pathname = usePathname();
    const [mobileOpen, setMobileOpen] = useState(false);

    return (
        <header className="sticky top-0 z-40 border-b border-secondary bg-primary/95 backdrop-blur-sm">
            <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
                <div className="flex items-center gap-8">
                    <Link
                        href="/"
                        className="flex items-center gap-2.5 rounded-md outline-brand transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
                        aria-label={brand.name}
                    >
                        {hasLogo ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={brand.logoPath} alt={brand.name} className="h-8 w-auto" />
                        ) : (
                            <span className="flex size-8 items-center justify-center rounded-lg bg-brand-solid text-sm font-bold tracking-tight text-white">
                                JC
                            </span>
                        )}
                        <span className="text-base font-semibold tracking-tight text-primary">{brand.short}</span>
                    </Link>

                    <nav aria-label="Điều hướng chính" className="hidden items-center gap-1 md:flex">
                        {NAV_ITEMS.map((item) => {
                            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    aria-current={active ? "page" : undefined}
                                    className={cx(
                                        "rounded-lg px-3 py-2 text-sm font-medium outline-brand transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2",
                                        active
                                            ? "bg-brand-primary_alt text-brand-secondary"
                                            : "text-secondary hover:bg-primary_hover hover:text-primary",
                                    )}
                                >
                                    {item.label}
                                </Link>
                            );
                        })}
                    </nav>
                </div>

                <div className="hidden items-center gap-2 md:flex">
                    <ThemeToggle />
                    {actor ? (
                        <div className="flex items-center gap-2">
                            <span className="hidden text-xs font-medium text-tertiary lg:inline">
                                {actor.name} · {ROLE_LABEL[actor.role]}
                            </span>
                            <Button href={actor.dashboardHref} color="primary" size="sm" iconTrailing={ArrowRight}>
                                Vào {ROLE_LABEL[actor.role].toLowerCase()}
                            </Button>
                        </div>
                    ) : (
                        <>
                            <Button href="/login" color="tertiary" size="sm">
                                Đăng nhập
                            </Button>
                            <Button href="/register" color="primary" size="sm">
                                Đăng ký
                            </Button>
                        </>
                    )}
                </div>

                <div className="flex items-center gap-1.5 md:hidden">
                    <ThemeToggle />
                    <button
                        type="button"
                        onClick={() => setMobileOpen((v) => !v)}
                        aria-expanded={mobileOpen}
                        aria-controls="public-mobile-nav"
                        aria-label={mobileOpen ? "Đóng menu" : "Mở menu"}
                        className="inline-flex size-9 items-center justify-center rounded-lg text-secondary outline-brand transition hover:bg-primary_hover hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                        {mobileOpen ? <XClose className="size-5" aria-hidden="true" /> : <Menu01 className="size-5" aria-hidden="true" />}
                    </button>
                </div>
            </div>

            {mobileOpen && (
                <div id="public-mobile-nav" className="border-t border-secondary bg-primary px-4 py-4 md:hidden">
                    <nav aria-label="Điều hướng di động" className="flex flex-col gap-1">
                        {NAV_ITEMS.map((item) => {
                            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    onClick={() => setMobileOpen(false)}
                                    aria-current={active ? "page" : undefined}
                                    className={cx(
                                        "rounded-lg px-3 py-2.5 text-sm font-medium outline-brand transition focus-visible:outline-2 focus-visible:outline-offset-2",
                                        active ? "bg-brand-primary_alt text-brand-secondary" : "text-secondary hover:bg-primary_hover hover:text-primary",
                                    )}
                                >
                                    {item.label}
                                </Link>
                            );
                        })}
                    </nav>
                    <div className="mt-4 flex flex-col gap-2 border-t border-secondary pt-4">
                        {actor ? (
                            <>
                                <p className="px-1 text-xs text-tertiary">
                                    Đang đăng nhập: <span className="font-medium text-primary">{actor.name}</span> ({ROLE_LABEL[actor.role]})
                                </p>
                                <Button href={actor.dashboardHref} color="primary" size="md" iconTrailing={ArrowRight} className="w-full" onClick={() => setMobileOpen(false)}>
                                    Vào {ROLE_LABEL[actor.role].toLowerCase()}
                                </Button>
                            </>
                        ) : (
                            <>
                                <Button href="/login" color="secondary" size="md" className="w-full" onClick={() => setMobileOpen(false)}>
                                    Đăng nhập
                                </Button>
                                <Button href="/register" color="primary" size="md" className="w-full" onClick={() => setMobileOpen(false)}>
                                    Đăng ký
                                </Button>
                            </>
                        )}
                    </div>
                </div>
            )}
        </header>
    );
}
