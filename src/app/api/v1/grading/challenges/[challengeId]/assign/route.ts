import { z } from "zod";
import { route } from "@/lib/api";
import { assignGraders } from "@/modules/grading/service";

const assignSchema = z.object({
    graderIds: z.array(z.string().uuid()).min(1, "Cần chọn ít nhất một người chấm"),
});

export const POST = route(
    { roles: ["COMPANY"], body: assignSchema },
    ({ actor, params, body }) => assignGraders(actor, params.challengeId!, body.graderIds),
);
