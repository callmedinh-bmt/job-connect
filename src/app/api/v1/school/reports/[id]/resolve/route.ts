import { route } from "@/lib/api";
import { resolveViolationReportSchema } from "@/modules/school/dto";
import { resolveViolationReport } from "@/modules/school/service";

export const POST = route({ roles: ["SCHOOL"], body: resolveViolationReportSchema }, async ({ actor, params, body }) => {
    await resolveViolationReport(actor, params.id ?? "", body);
    return { resolved: true };
});
