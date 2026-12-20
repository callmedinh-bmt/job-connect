import type { ReactNode } from "react";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader, type SiteHeaderActor } from "@/components/marketing/site-header";
import { getActor, homeFor } from "@/lib/session";

export default async function PublicLayout({ children }: { children: ReactNode }) {
    const actor = await getActor();
    const headerActor: SiteHeaderActor | null = actor
        ? {
              name: actor.name,
              role: actor.role,
              dashboardHref: homeFor(actor.role),
          }
        : null;


    return (
        <div className="flex min-h-screen flex-col bg-primary text-primary">
            <SiteHeader actor={headerActor} />
            <main id="main" className="flex-1">
                {children}
            </main>
            <SiteFooter actor={headerActor} />
        </div>
    );
}
