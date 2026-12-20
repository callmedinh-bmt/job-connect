import { route } from "@/lib/api";
import { verifyCompanySchema } from "@/modules/school/dto";
import { verifyCompany } from "@/modules/school/service";

export const POST = route({ roles: ["SCHOOL"], body: verifyCompanySchema }, async ({ actor, params, body }) => {
    await verifyCompany(actor, params.id ?? "", body.note);
    return { verified: true };
});
