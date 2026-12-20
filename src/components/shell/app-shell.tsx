import type { ReactNode } from "react";
import { Sidebar, type SidebarUser } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";
import type { UserRole } from "@/modules/common/enums";

export interface AppShellProps {
    role: UserRole;
    user: SidebarUser;
    unreadCount: number;
    children: ReactNode;
}

/** Khung ứng dụng dùng chung cho 3 vai trò: Sidebar cố định + Topbar + vùng nội dung chính. */
export function AppShell({ role, user, unreadCount, children }: AppShellProps) {
    return (
        <div className="flex min-h-dvh bg-secondary">
            <Sidebar role={role} user={user} />
            <div className="flex min-w-0 flex-1 flex-col">
                <Topbar role={role} user={user} unreadCount={unreadCount} />
                <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 outline-hidden md:px-8 md:py-8">
                    {children}
                </main>
            </div>
        </div>
    );
}
