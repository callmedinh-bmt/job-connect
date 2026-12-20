import { z } from "zod";
import { route } from "@/lib/api";
import { updateProfileSchema } from "@/modules/student/dto";
import { getMyProfile, previewAsCompany, updateProfile } from "@/modules/student/service";

const profileQuerySchema = z.object({
    preview: z.enum(["company"]).optional(),
});

export const GET = route(
    { roles: ["STUDENT"], query: profileQuerySchema },
    async ({ actor, query }) => (query.preview === "company" ? previewAsCompany(actor) : getMyProfile(actor)),
);

export const PATCH = route(
    { roles: ["STUDENT"], body: updateProfileSchema },
    async ({ actor, body }) => updateProfile(actor, body),
);
