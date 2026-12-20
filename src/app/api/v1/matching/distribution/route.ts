import { route } from "@/lib/api";
import { distributionQuerySchema } from "@/modules/matching/dto";
import { distribution } from "@/modules/matching/service";

export const GET = route(
    {
        roles: ["COMPANY"],
        query: distributionQuerySchema,
        limit: { bucket: "match:dist", max: 60, windowSeconds: 60 },
    },
    ({ actor, query }) => distribution(actor, query.challengeId),
);
