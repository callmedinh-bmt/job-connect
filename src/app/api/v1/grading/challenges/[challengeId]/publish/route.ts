import { z } from "zod";
import { route } from "@/lib/api";
import { publishResults } from "@/modules/grading/service";

const publishSchema = z.object({
    feedback: z.record(z.string(), z.string()).optional(),
});

export const POST = route(
    { roles: ["COMPANY"], body: publishSchema },
    ({ actor, params, body }) => publishResults(actor, params.challengeId!, body.feedback),
);
