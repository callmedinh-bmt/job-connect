import { route } from "@/lib/api";
import { auditLogFilterSchema } from "@/modules/school/dto";
import { queryAuditLogs } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"], query: auditLogFilterSchema }, ({ actor, query }) =>
    queryAuditLogs(actor, query),
);
