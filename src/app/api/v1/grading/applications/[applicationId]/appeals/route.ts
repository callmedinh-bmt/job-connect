import { z } from "zod";
import { route } from "@/lib/api";
import { submitAppeal } from "@/modules/grading/service";

const submitAppealSchema = z.object({
    reason: z.string().trim().min(1, "Vui lòng nhập lý do phúc tra").max(3000),
});

export const POST = route(
    { roles: ["STUDENT"], body: submitAppealSchema, status: 201 },
    ({ actor, params, body }) => submitAppeal(actor, params.applicationId!, body.reason),
);
