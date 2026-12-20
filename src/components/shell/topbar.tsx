"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronRight, Menu01, SearchLg, XClose } from "@untitledui/icons";
import {
    Dialog as AriaDialog,
    Modal as AriaModal,
    ModalOverlay as AriaModalOverlay,
} from "react-aria-components";
import { ButtonUtility } from "@/components/base/buttons/button-utility";
import { NAV_BY_ROLE, findActiveItem } from "@/components/shell/nav-config";
import { NotificationBell } from "@/components/shell/notification-bell";
import { SidebarNav, type SidebarUser } from "@/components/shell/sidebar";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { UserMenu } from "@/components/shell/user-menu";
import type { UserRole } from "@/modules/common/enums";
import { ROLE_LABEL } from "@/modules/common/labels";
import { cx } from "@/utils/cx";

export interface TopbarProps {
    role: UserRole;
    user: SidebarUser;
    unreadCount: number;
}

export function Topbar({ role, user, unreadCount }: TopbarProps) {
    const pathname = usePathname();
    const router = useRouter();
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [query, setQuery] = useState("");

    const nav = NAV_BY_ROLE[role];
    const active = findActiveItem(nav.items, pathname);
    const isHome = active?.href === nav.home;

    function handleSearch(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const trimmed = query.trim();
        const url = trimmed ? `${nav.searchHref}?q=${encodeURIComponent(trimmed)}` : nav.searchHref;
        router.push(url);
    }

    return (
        <>
            <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-secondary bg-primary/95 px-4 backdrop-blur-xs md:px-6">
                <div className="flex min-w-0 items-center gap-3">
                    <div className="md:hidden">
                        <ButtonUtility
                            size="sm"
                            color="tertiary"
                            icon={Menu01}
                            tooltip="Mở menu điều hướng"
                            aria-label="Mở menu điều hướng"
                            onClick={() => setDrawerOpen(true)}
                        />
                    </div>

                    <nav aria-label="Đường dẫn" className="flex min-w-0 items-center gap-1.5 text-sm">
                        <Link
                            href={nav.home}
                            className="truncate font-medium text-tertiary outline-brand transition duration-100 ease-linear hover:text-secondary focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                            {ROLE_LABEL[role]}
                        </Link>
                        {active && !isHome && (
                            <>
                                <ChevronRight className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" />
                                <span className="truncate font-semibold text-primary" aria-current="page">
                                    {active.label}
                                </span>
                            </>
                        )}
                    </nav>
                </div>

                <div className="flex items-center gap-2 sm:gap-3">
                    <form onSubmit={handleSearch} role="search" className="relative hidden sm:block">
                        <label htmlFor="topbar-quick-search" className="sr-only">
                            {nav.searchPlaceholder}
                        </label>
                        <SearchLg
                            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-quaternary"
                            aria-hidden="true"
                        />
                        <input
                            id="topbar-quick-search"
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={nav.searchPlaceholder}
                            className="h-9 w-48 rounded-lg bg-primary pr-3 pl-9 text-sm text-primary shadow-xs ring-1 ring-primary transition duration-100 ease-linear ring-inset placeholder:text-placeholder focus:ring-2 focus:ring-brand focus:outline-hidden lg:w-64"
                        />
                    </form>

                    <NotificationBell href={nav.notificationsHref} unreadCount={unreadCount} />
                    <ThemeToggle />
                    <UserMenu role={role} user={user} />
                </div>
            </header>

            <AriaModalOverlay
                isOpen={drawerOpen}
                onOpenChange={setDrawerOpen}
                isDismissable
                className={({ isEntering, isExiting }) =>
                    cx(
                        "fixed inset-0 z-50 flex bg-overlay/70 backdrop-blur-xs md:hidden",
                        isEntering && "animate-in fade-in duration-200",
                        isExiting && "animate-out fade-out duration-150",
                    )
                }
            >
                <AriaModal
                    className={({ isEntering, isExiting }) =>
                        cx(
                            "h-dvh w-72 max-w-[85vw] bg-primary shadow-xl ring-1 ring-secondary outline-hidden",
                            isEntering && "animate-in slide-in-from-left duration-200",
                            isExiting && "animate-out slide-out-to-left duration-150",
                        )
                    }
                >
                    <AriaDialog aria-label="Menu điều hướng" className="relative flex h-full flex-col outline-hidden">
                        <button
                            type="button"
                            onClick={() => setDrawerOpen(false)}
                            aria-label="Đóng menu điều hướng"
                            className="absolute top-4 right-3 z-10 flex size-8 cursor-pointer items-center justify-center rounded-lg text-fg-quaternary outline-brand transition hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                            <XClose className="size-5" aria-hidden="true" />
                        </button>
                        <SidebarNav role={role} user={user} expanded onNavigate={() => setDrawerOpen(false)} />
                    </AriaDialog>
                </AriaModal>
            </AriaModalOverlay>
        </>
    );
}
