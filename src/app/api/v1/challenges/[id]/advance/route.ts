import { z } from "zod";
import { route } from "@/lib/api";
import { advanceChallenge } from "@/modules/challenge/service";
import { CHALLENGE_STATUS } from "@/modules/common/enums";

const advanceSchema = z.object({
    to: z.enum(CHALLENGE_STATUS),
});

export const POST = route(
    { roles: ["COMPANY"], body: advanceSchema },
    async ({ actor, params, body }) => {
        await advanceChallenge(actor, params.id!, body.to);
        return { status: body.to };
    },
);
