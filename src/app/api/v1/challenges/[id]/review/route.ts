import { route } from "@/lib/api";
import { reviewDecisionSchema } from "@/modules/challenge/dto";
import { decideReview } from "@/modules/challenge/service";

export const POST = route(
    { roles: ["SCHOOL"], body: reviewDecisionSchema },
    async ({ actor, params, body }) => {
        await decideReview(actor, params.id!, body);
        return { decision: body.decision };
    },
);
