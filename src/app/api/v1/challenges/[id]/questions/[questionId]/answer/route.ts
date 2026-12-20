import { z } from "zod";
import { route } from "@/lib/api";
import { answerQuestion } from "@/modules/challenge/service";

const answerSchema = z.object({
    answer: z.string().trim().min(1, "Nội dung trả lời không được để trống").max(3000),
});

export const POST = route(
    { roles: ["COMPANY"], body: answerSchema },
    async ({ actor, params, body }) => {
        await answerQuestion(actor, params.questionId!, body.answer);
        return { answered: true };
    },
);
