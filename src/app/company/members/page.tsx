import { requirePageActor } from "@/lib/session";
import { getMyCompanyProfile, listMembers } from "@/modules/company/service";
import {
    CompanyMembersView,
    type CompanyMemberItem,
} from "@/components/company/members/company-members-view";

export default async function CompanyMembersPage() {
    const actor = await requirePageActor("COMPANY");
    const [profile, members] = await Promise.all([getMyCompanyProfile(actor), listMembers(actor)]);

    const serialized: CompanyMemberItem[] = members.map((m) => ({
        id: m.id,
        userId: m.userId,
        name: m.name,
        email: m.email,
        role: m.role,
        status: m.status,
        createdAt: m.createdAt.toISOString(),
    }));

    return (
        <CompanyMembersView
            companyName={profile.company.name}
            currentUserId={actor.id}
            currentMemberRole={profile.memberRole}
            members={serialized}
        />
    );
}
