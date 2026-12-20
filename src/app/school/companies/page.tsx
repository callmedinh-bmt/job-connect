import { requirePageActor } from "@/lib/session";
import type { CompanyStatus } from "@/modules/common/enums";
import { COMPANY_STATUS } from "@/modules/common/enums";
import { listCompanies } from "@/modules/school/queries";
import { CompanyListView, type CompanyListItem } from "@/components/school/companies/company-list-view";

interface PageProps {
    searchParams: Promise<{
        q?: string;
        status?: string;
        cursor?: string;
    }>;
}

export default async function SchoolCompaniesPage({ searchParams }: PageProps) {
    const [actor, sp] = await Promise.all([requirePageActor("SCHOOL"), searchParams]);

    const status = COMPANY_STATUS.includes(sp.status as CompanyStatus)
        ? (sp.status as CompanyStatus)
        : undefined;

    const page = await listCompanies(actor, {
        q: sp.q?.trim() || undefined,
        status,
        cursor: sp.cursor || undefined,
        limit: 20,
    });

    const items: CompanyListItem[] = page.items.map((raw) => {
        const r = raw as {
            id: string;
            name: string;
            taxCode: string | null;
            industry: string;
            size: string;
            representative: string;
            status: string;
            verifiedAt: Date | null;
            createdAt: Date;
        };
        return {
            id: r.id,
            name: r.name,
            taxCode: r.taxCode,
            industry: r.industry,
            size: r.size,
            representative: r.representative,
            status: r.status,
            verifiedAt: r.verifiedAt ? r.verifiedAt.toISOString() : null,
            createdAt: r.createdAt.toISOString(),
        };
    });

    return <CompanyListView items={items} nextCursor={page.nextCursor} />;
}
