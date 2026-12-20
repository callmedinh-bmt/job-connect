import { z } from "zod";
import { route } from "@/lib/api";
import { getActor } from "@/lib/session";
import { askQuestion } from "@/modules/challenge/service";
import { listChallengeQuestions } from "@/modules/report/queries";

const askSchema = z.object({
    question: z.string().trim().min(1, "Nội dung câu hỏi không được để trống").max(2000),
});

export const GET = route(
    { public: true, limit: { bucket: "pub:challenge:questions", max: 120, windowSeconds: 60 } },
    async ({ params, requestId }) => {
        const actor = await getActor(requestId);
        return listChallengeQuestions(actor, params.id!);
    },
);

export const POST = route(
    { body: askSchema, status: 201 },
    ({ actor, params, body }) => askQuestion(actor, params.id!, body.question),
);
