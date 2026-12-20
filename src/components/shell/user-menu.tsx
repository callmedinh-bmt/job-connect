"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, LogOut01, Settings01 } from "@untitledui/icons";
import { Button as AriaButton } from "react-aria-components";
import { Avatar } from "@/components/base/avatar/avatar";
import { Dropdown } from "@/components/base/dropdown/dropdown";
import { NAV_BY_ROLE } from "@/components/shell/nav-config";
import { initialsOf, type SidebarUser } from "@/components/shell/sidebar";
import { useToast } from "@/components/shared/toast";
import { signOut } from "@/lib/auth-client";
import type { UserRole } from "@/modules/common/enums";
import { ROLE_LABEL } from "@/modules/common/labels";

export interface UserMenuProps {
    role: UserRole;
    user: SidebarUser;
}

export function UserMenu({ role, user }: UserMenuProps) {
    const router = useRouter();
    const toast = useToast();
    const [isSigningOut, setIsSigningOut] = useState(false);
    const nav = NAV_BY_ROLE[role];

    async function handleSignOut() {
        if (isSigningOut) return;
        setIsSigningOut(true);
        try {
            await signOut();
            router.push("/login");
            router.refresh();
        } catch {
            toast.error("Không thể đăng xuất lúc này. Vui lòng thử lại.");
            setIsSigningOut(false);
        }
    }

    return (
        <Dropdown.Root>
            <AriaButton
                aria-label={`Tài khoản ${user.name}`}
                className="flex cursor-pointer items-center gap-2 rounded-lg p-1 outline-brand transition duration-100 ease-linear hover:bg-primary_hover focus-visible:outline-2 focus-visible:outline-offset-2"
            >
                <Avatar size="sm" initials={initialsOf(user.name)} alt={user.name} />
                <span className="hidden max-w-32 truncate text-sm font-semibold text-secondary lg:inline">{user.name}</span>
                <ChevronDown className="hidden size-4 text-fg-quaternary lg:inline" aria-hidden="true" />
            </AriaButton>

            <Dropdown.Popover placement="bottom end" className="w-64">
                <div className="border-b border-secondary px-3.5 py-3">
                    <p className="truncate text-sm font-semibold text-primary">{user.name}</p>
                    <p className="truncate text-xs text-tertiary">{user.email}</p>
                    <p className="mt-0.5 text-xs font-medium text-brand-secondary">{ROLE_LABEL[role]}</p>
                </div>

                <Dropdown.Menu
                    aria-label="Menu tài khoản"
                    onAction={(key) => {
                        if (key === "account") router.push(nav.accountHref);
                        if (key === "signout") void handleSignOut();
                    }}
                >
                    <Dropdown.Item id="account" icon={Settings01} label={nav.accountLabel} />
                    <Dropdown.Separator />
                    <Dropdown.Item
                        id="signout"
                        icon={LogOut01}
                        label={isSigningOut ? "Đang đăng xuất..." : "Đăng xuất"}
                        isDisabled={isSigningOut}
                    />
                </Dropdown.Menu>
            </Dropdown.Popover>
        </Dropdown.Root>
    );
}
