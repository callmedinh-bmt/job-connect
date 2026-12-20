import { route } from "@/lib/api";
import { resolveAppealSchema } from "@/modules/school/dto";
import { resolveAppeal } from "@/modules/school/service";

export const POST = route({ roles: ["SCHOOL"], body: resolveAppealSchema }, async ({ actor, params, body }) => {
    await resolveAppeal(actor, params.id ?? "", body.decision, body.resolution);
    return { resolved: true };
});
