import { z } from "zod";
import { route } from "@/lib/api";
import { replyAppeal } from "@/modules/grading/service";

const replySchema = z.object({
    reply: z.string().trim().min(1, "Vui lòng nhập nội dung phản hồi").max(3000),
});

export const POST = route(
    { roles: ["COMPANY"], body: replySchema },
    async ({ actor, params, body }) => {
        await replyAppeal(actor, params.appealId!, body.reply);
        return { replied: true };
    },
);
