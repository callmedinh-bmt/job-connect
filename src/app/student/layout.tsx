import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { requirePageActor } from "@/lib/session";
import { unreadCount } from "@/modules/notification/service";

export default async function StudentLayout({ children }: { children: ReactNode }) {
    const actor = await requirePageActor("STUDENT");
    const count = await unreadCount(actor.id);

    return (
        <AppShell role="STUDENT" user={{ name: actor.name, email: actor.email }} unreadCount={count}>
            {children}
        </AppShell>
    );
}
