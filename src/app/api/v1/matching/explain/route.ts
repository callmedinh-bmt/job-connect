import { route } from "@/lib/api";
import { explainQuerySchema } from "@/modules/matching/dto";
import { getExplanation } from "@/modules/matching/service";

export const GET = route(
    {
        roles: ["STUDENT", "COMPANY", "SCHOOL"],
        query: explainQuerySchema,
        limit: { bucket: "match:explain", max: 120, windowSeconds: 60 },
    },
    ({ actor, query }) => getExplanation(actor, query.challengeId, query.studentId),
);
