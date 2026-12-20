import { existsSync } from "node:fs";
import path from "node:path";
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

    const hasLogo = existsSync(path.join(process.cwd(), "public", "brand", "ptit-logo.svg"));

    return (
        <div className="flex min-h-screen flex-col bg-primary text-primary">
            <SiteHeader actor={headerActor} hasLogo={hasLogo} />
            <main id="main" className="flex-1">
                {children}
            </main>
            <SiteFooter actor={headerActor} hasLogo={hasLogo} />
        </div>
    );
}
