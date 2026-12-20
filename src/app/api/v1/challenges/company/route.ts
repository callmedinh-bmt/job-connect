import { route } from "@/lib/api";
import { companyChallengesQuerySchema } from "@/modules/report/dto";
import { listCompanyChallenges } from "@/modules/report/queries";

export const GET = route(
    { roles: ["COMPANY"], query: companyChallengesQuerySchema },
    ({ actor, query }) => listCompanyChallenges(actor, query),
);
