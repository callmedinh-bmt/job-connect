"use client";

import { Bell01 } from "@untitledui/icons";
import { Link as AriaLink } from "react-aria-components";
import { formatNumber } from "@/lib/datetime";

export interface NotificationBellProps {
    href: string;
    unreadCount: number;
}

export function NotificationBell({ href, unreadCount }: NotificationBellProps) {
    const label = unreadCount > 0 ? `Thông báo, ${unreadCount} chưa đọc` : "Thông báo";
    return (
        <AriaLink
            href={href}
            aria-label={label}
            className="relative flex size-9 items-center justify-center rounded-lg text-fg-quaternary outline-brand transition duration-100 ease-linear hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2 focus-visible:outline-offset-2"
        >
            <Bell01 className="size-5" aria-hidden="true" />
            {unreadCount > 0 && (
                <span aria-hidden="true" className="tabular absolute -top-0.5 -right-0.5 flex min-w-4.5 items-center justify-center rounded-full bg-brand-solid px-1 text-[11px] leading-4.5 font-semibold text-white ring-2 ring-bg-primary">
                    {unreadCount > 99 ? "99+" : formatNumber(unreadCount)}
                </span>
            )}
        </AriaLink>
    );
}
