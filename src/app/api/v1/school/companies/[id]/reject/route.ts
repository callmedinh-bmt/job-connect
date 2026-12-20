import { route } from "@/lib/api";
import { reasonRequiredSchema } from "@/modules/school/dto";
import { rejectCompany } from "@/modules/school/service";

export const POST = route({ roles: ["SCHOOL"], body: reasonRequiredSchema }, async ({ actor, params, body }) => {
    await rejectCompany(actor, params.id ?? "", body.reason);
    return { rejected: true };
});
