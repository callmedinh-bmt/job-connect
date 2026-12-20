import { route } from "@/lib/api";
import { companyReportQuerySchema } from "@/modules/report/dto";
import { companyReport } from "@/modules/report/queries";

export const GET = route(
    { roles: ["COMPANY"], query: companyReportQuerySchema },
    ({ actor, query }) => companyReport(actor, query),
);
