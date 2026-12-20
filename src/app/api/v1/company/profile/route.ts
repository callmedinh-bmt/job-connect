import { z } from "zod";
import { route } from "@/lib/api";
import { requireActor } from "@/lib/session";
import { updateCompanySchema } from "@/modules/company/dto";
import { getCompanyPublicProfile, getMyCompanyProfile, updateCompany } from "@/modules/company/service";

const companyProfileQuerySchema = z.object({
    slug: z.string().trim().min(1).optional(),
    id: z.string().uuid().optional(),
});

export const GET = route(
    { public: true, query: companyProfileQuerySchema },
    async ({ query, requestId }) => {
        const slugOrId = query.slug ?? query.id;
        if (slugOrId) {
            return getCompanyPublicProfile(slugOrId);
        }
        const actor = await requireActor(["COMPANY"], requestId);
        return getMyCompanyProfile(actor);
    },
);

export const PATCH = route(
    { roles: ["COMPANY"], body: updateCompanySchema },
    async ({ actor, body }) => updateCompany(actor, body),
);
