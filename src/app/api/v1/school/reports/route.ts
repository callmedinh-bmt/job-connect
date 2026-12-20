import { route } from "@/lib/api";
import { reportViolationSchema, violationReportFilterSchema } from "@/modules/school/dto";
import { listViolationReports, reportViolation } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"], query: violationReportFilterSchema }, ({ actor, query }) =>
    listViolationReports(actor, query),
);

export const POST = route(
    { roles: ["STUDENT", "COMPANY"], body: reportViolationSchema, status: 201 },
    ({ actor, body }) => reportViolation(actor, body.challengeId, body.reason),
);
