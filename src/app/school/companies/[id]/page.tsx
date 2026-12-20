import { notFound } from "next/navigation";
import { requirePageActor } from "@/lib/session";
import { AppError } from "@/modules/common/errors";
import { getCompanyDetail } from "@/modules/school/queries";
import { CompanyDetailView, type CompanyDetailData } from "@/components/school/companies/company-detail-view";

interface PageProps {
    params: Promise<{ id: string }>;
}

export default async function SchoolCompanyDetailPage({ params }: PageProps) {
    const [actor, { id }] = await Promise.all([requirePageActor("SCHOOL"), params]);

    let detail: Awaited<ReturnType<typeof getCompanyDetail>>;
    try {
        detail = await getCompanyDetail(actor, id);
    } catch (err) {
        if (err instanceof AppError && err.code === "NOT_FOUND") {
            notFound();
        }
        throw err;
    }

    const company: CompanyDetailData = {
        id: detail.id,
        name: detail.name,
        slug: detail.slug,
        taxCode: detail.taxCode,
        industry: detail.industry,
        size: detail.size,
        address: detail.address,
        website: detail.website,
        description: detail.description,
        representative: detail.representative ?? "",
        status: detail.status,
        verifiedAt: detail.verifiedAt ? detail.verifiedAt.toISOString() : null,
        createdAt: detail.createdAt.toISOString(),
        challengesCount: detail.challengesCount,
        verifications: detail.verifications.map((v) => ({
            id: v.id,
            status: v.status,
            licenseFileKey: v.licenseFileKey,
            licenseFileName: v.licenseFileName,
            note: v.note,
            reviewedAt: v.reviewedAt ? v.reviewedAt.toISOString() : null,
            createdAt: v.createdAt.toISOString(),
        })),
        members: detail.members.map((m) => ({
            userId: m.userId,
            memberRole: m.memberRole,
            name: m.name,
            email: m.email,
            userStatus: m.userStatus,
        })),
    };

    return <CompanyDetailView company={company} />;
}
