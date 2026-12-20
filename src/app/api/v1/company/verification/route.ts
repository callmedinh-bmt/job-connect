import { route } from "@/lib/api";
import { requestVerificationSchema } from "@/modules/company/dto";
import { getMyCompanyProfile, requestVerification } from "@/modules/company/service";

export const GET = route(
    { roles: ["COMPANY"] },
    async ({ actor }) => {
        const profile = await getMyCompanyProfile(actor);
        return { status: profile.company.status, verifications: profile.verifications };
    },
);

export const POST = route(
    { roles: ["COMPANY"], body: requestVerificationSchema, status: 201 },
    async ({ actor, body }) => requestVerification(actor, body),
);
