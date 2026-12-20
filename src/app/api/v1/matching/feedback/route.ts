import { route } from "@/lib/api";
import { feedbackBodySchema } from "@/modules/matching/dto";
import { reportWrongScore } from "@/modules/matching/service";

export const POST = route(
    {
        roles: ["STUDENT", "COMPANY", "SCHOOL"],
        body: feedbackBodySchema,
        limit: { bucket: "match:feedback", max: 20, windowSeconds: 60 },
        status: 201,
    },
    ({ actor, body }) => reportWrongScore(actor, body),
);
