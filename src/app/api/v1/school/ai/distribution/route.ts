import { route } from "@/lib/api";
import { aiDistributionFilterSchema } from "@/modules/school/dto";
import { getAiScoreDistribution } from "@/modules/school/service";

export const GET = route({ roles: ["SCHOOL"], query: aiDistributionFilterSchema }, ({ actor, query }) =>
    getAiScoreDistribution(actor, query),
);
