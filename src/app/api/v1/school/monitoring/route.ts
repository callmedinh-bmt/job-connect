import { z } from "zod";
import { route } from "@/lib/api";
import { activeChallengeFilterSchema } from "@/modules/school/dto";
import { listActiveChallenges, listOverdueResults } from "@/modules/school/service";

const monitoringQuerySchema = activeChallengeFilterSchema.extend({
    view: z.enum(["active", "overdue"]).default("active"),
});

export const GET = route({ roles: ["SCHOOL"], query: monitoringQuerySchema }, ({ actor, query }) => {
    if (query.view === "overdue") {
        return listOverdueResults(actor, { cursor: query.cursor, limit: query.limit });
    }
    return listActiveChallenges(actor, query);
});
