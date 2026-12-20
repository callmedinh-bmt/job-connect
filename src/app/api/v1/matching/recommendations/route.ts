import { route } from "@/lib/api";
import { recommendationsQuerySchema } from "@/modules/matching/dto";
import { recommendChallengesForStudent } from "@/modules/matching/service";

export const GET = route(
    {
        roles: ["STUDENT"],
        query: recommendationsQuerySchema,
        limit: { bucket: "match:rec", max: 60, windowSeconds: 60 },
    },
    ({ actor, query }) => recommendChallengesForStudent(actor, query.limit),
);
