import { route } from "@/lib/api";
import { reasonRequiredSchema } from "@/modules/school/dto";
import { suspendCompany } from "@/modules/school/service";

export const POST = route({ roles: ["SCHOOL"], body: reasonRequiredSchema }, async ({ actor, params, body }) => {
    await suspendCompany(actor, params.id ?? "", body.reason);
    return { suspended: true };
});
