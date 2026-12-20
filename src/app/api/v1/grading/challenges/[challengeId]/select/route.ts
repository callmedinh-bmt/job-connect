import { z } from "zod";
import { route } from "@/lib/api";
import { selectCandidates } from "@/modules/grading/service";

const selectSchema = z.object({
    applicationIds: z.array(z.string().uuid()).min(1, "Cần chọn ít nhất một ứng viên"),
});

export const POST = route(
    { roles: ["COMPANY"], body: selectSchema },
    ({ actor, params, body }) => selectCandidates(actor, params.challengeId!, body.applicationIds),
);
