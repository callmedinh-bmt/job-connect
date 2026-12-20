import { z } from "zod";
import { route } from "@/lib/api";
import { resolveAppeal } from "@/modules/grading/service";

const resolveSchema = z.object({
    decision: z.enum(["UPHELD", "ADJUSTED"]),
    resolution: z.string().trim().min(1, "Vui lòng nhập kết luận giải quyết").max(3000),
});

export const POST = route(
    { roles: ["SCHOOL"], body: resolveSchema },
    async ({ actor, params, body }) => {
        await resolveAppeal(actor, params.appealId!, body.decision, body.resolution);
        return { resolved: true };
    },
);
