import { z } from "zod";
import { route } from "@/lib/api";
import { cancelChallenge } from "@/modules/challenge/service";

const cancelSchema = z.object({
    reason: z.string().trim().min(1, "Bắt buộc nhập lý do hủy").max(2000),
});

export const POST = route(
    { roles: ["COMPANY"], body: cancelSchema },
    async ({ actor, params, body }) => {
        await cancelChallenge(actor, params.id!, body.reason);
        return { cancelled: true };
    },
);
