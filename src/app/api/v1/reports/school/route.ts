import { route } from "@/lib/api";
import { schoolReportQuerySchema } from "@/modules/report/dto";
import { schoolReport } from "@/modules/report/queries";

export const GET = route(
    { roles: ["SCHOOL"], query: schoolReportQuerySchema },
    ({ actor, query }) => schoolReport(actor, query),
);
