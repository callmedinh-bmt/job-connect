import { route } from "@/lib/api";
import { saveScoresSchema } from "@/modules/grading/dto";
import { saveScores } from "@/modules/grading/service";

export const PUT = route(
    { roles: ["COMPANY"], body: saveScoresSchema },
    async ({ actor, params, body }) => {
        await saveScores(actor, params.applicationId!, body);
        return { saved: true };
    },
);
