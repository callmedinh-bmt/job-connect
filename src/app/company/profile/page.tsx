import { requirePageActor } from "@/lib/session";
import { getMyCompanyProfile } from "@/modules/company/service";
import {
    CompanyProfileView,
    type CompanyProfileData,
} from "@/components/company/profile/company-profile-view";

export default async function CompanyProfilePage() {
    const actor = await requirePageActor("COMPANY");
    const profile = await getMyCompanyProfile(actor);

    const serialized: CompanyProfileData = {
        company: {
            id: profile.company.id,
            name: profile.company.name,
            slug: profile.company.slug,
            description: profile.company.description,
            industry: profile.company.industry,
            size: profile.company.size,
            address: profile.company.address,
            website: profile.company.website,
            logoUrl: profile.company.logoUrl,
            taxCode: profile.company.taxCode,
            representative: profile.company.representative,
            status: profile.company.status,
            verifiedAt: profile.company.verifiedAt ? profile.company.verifiedAt.toISOString() : null,
        },
        memberRole: profile.memberRole,
        stats: profile.stats,
        verifications: profile.verifications.map((v) => ({
            id: v.id,
            status: v.status,
            licenseFileName: v.licenseFileName,
            note: v.note,
            reviewedAt: v.reviewedAt ? v.reviewedAt.toISOString() : null,
            createdAt: v.createdAt.toISOString(),
        })),
    };

    return <CompanyProfileView data={serialized} />;
}
