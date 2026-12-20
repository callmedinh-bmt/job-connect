"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Link03 } from "@untitledui/icons";
import { Avatar } from "@/components/base/avatar/avatar";
import { NAV_BY_ROLE, findActiveItem } from "@/components/shell/nav-config";
import { brand } from "@/config/brand";
import { ROLE_LABEL } from "@/modules/common/labels";
import type { UserRole } from "@/modules/common/enums";
import { cx } from "@/utils/cx";

export interface SidebarUser {
    name: string;
    email: string;
}

interface SidebarNavProps {
    role: UserRole;
    user: SidebarUser;
    /** Luôn hiện nhãn (dùng trong ngăn kéo mobile). */
    expanded?: boolean;
    onNavigate?: () => void;
}

export const initialsOf = (name: string) =>
    name.trim().split(/\s+/).slice(-2).map((w) => w[0]?.toUpperCase() ?? "").join("");

/** Nội dung sidebar: dùng chung cho cột cố định (desktop/tablet) và ngăn kéo (mobile). */
export function SidebarNav({ role, user, expanded = false, onNavigate }: SidebarNavProps) {
    const pathname = usePathname();
    const nav = NAV_BY_ROLE[role];
    const active = findActiveItem(nav.items, pathname);
    // Nhãn chỉ ẩn ở khoảng 768-1279px (sidebar thu gọn icon).
    const label = expanded ? "" : "hidden xl:inline";

    return (
        <div className="flex h-full flex-col gap-6 py-4">
            <Link href={nav.home} onClick={onNavigate} aria-label={`${brand.short} – về trang chủ`} className={cx("mx-3 flex items-center gap-3 rounded-lg px-2 py-1 outline-brand focus-visible:outline-2 focus-visible:outline-offset-2", !expanded && "justify-center xl:justify-start")}>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-solid text-white">
                    <Link03 className="size-5" aria-hidden="true" />
                </span>
                <span className={cx("text-lg font-semibold text-primary", label)}>{brand.short}</span>
            </Link>

            <nav aria-label="Menu chính" className="flex-1 overflow-y-auto px-3">
                <ul className="flex flex-col gap-1">
                    {nav.items.map((item) => {
                        const isActive = active?.href === item.href;
                        return (
                            <li key={item.href}>
                                <Link
                                    href={item.href}
                                    onClick={onNavigate}
                                    aria-current={isActive ? "page" : undefined}
                                    title={item.label}
                                    className={cx(
                                        "flex items-center gap-3 rounded-lg px-3 py-2 text-md font-semibold outline-brand transition duration-100 ease-linear focus-visible:outline-2 focus-visible:outline-offset-2",
                                        !expanded && "justify-center xl:justify-start",
                                        isActive ? "bg-brand-secondary text-brand-secondary" : "text-secondary hover:bg-primary_hover hover:text-secondary_hover",
                                    )}
                                >
                                    <item.icon className={cx("size-5 shrink-0", isActive ? "text-fg-brand-primary" : "text-fg-quaternary")} aria-hidden="true" />
                                    <span className={label}>{item.label}</span>
                                    {!expanded && <span className="sr-only xl:hidden">{item.label}</span>}
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            </nav>

            <div className={cx("mx-3 flex items-center gap-3 rounded-xl p-3 ring-1 ring-secondary", !expanded && "justify-center xl:justify-start")}>
                <Avatar size="md" initials={initialsOf(user.name)} alt={user.name} />
                <div className={cx("flex min-w-0 flex-col", label)}>
                    <p className="truncate text-sm font-semibold text-primary">{user.name}</p>
                    <p className="truncate text-sm text-tertiary">{ROLE_LABEL[role]}</p>
                </div>
            </div>
        </div>
    );
}

/** Cột cố định: 280px ở ≥1280px, thu gọn icon ở 768-1279px, ẩn ở mobile (dùng ngăn kéo trong Topbar). */
export function Sidebar(props: Omit<SidebarNavProps, "expanded" | "onNavigate">) {
    return (
        <aside className="sticky top-0 hidden h-dvh w-[72px] shrink-0 border-r border-secondary bg-primary md:block xl:w-[280px]">
            <SidebarNav {...props} />
        </aside>
    );
}
